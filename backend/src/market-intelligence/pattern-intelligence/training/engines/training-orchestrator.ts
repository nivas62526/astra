/**
 * ASTRA 006F-L — Training Orchestrator
 *
 * Coordinates the entire training pipeline:
 *   B  Compatibility gate
 *   C  Integrity validation
 *   D  Temporal split + leakage detection
 *   E  Feature preparation
 *   F  Label preparation (integrated in E)
 *   G  Training configuration (from input)
 *   H  Model fit
 *   I  Training diagnostics
 *   J  Artifact build
 *   K  Artifact integrity + registry
 *   M  Failure / recovery (transactional)
 *   N  Reproducibility (seed-based)
 *
 * If ANY stage fails, no model is registered.
 * The old approved model remains untouched.
 */

import { PatternDataset } from '../../dataset/pattern-dataset.types';
import {
  TrainingConfiguration,
  TrainingLabelDefinition,
  TrainingPipelineResult,
  TrainingRun,
  TrainingDiagnostics,
  TrainingProvenance,
  TrainingDatasetInfo,
  TRAINING_CONTRACT_VERSION,
  TRAINING_SCHEMA_VERSION,
  TRAINING_CONFIG_VERSION,
  TrainingFailureReason,
} from '../training.types';
import { DatasetCompatibilityGate } from '../gates/dataset-compatibility.gate';
import { DatasetIntegrityValidator } from '../gates/dataset-integrity.validator';
import {
  TemporalSplitEngine,
  LeakageDetector,
} from './temporal-split.engine';
import { FeaturePreparer } from './feature-preparer';
import {
  LogisticRegressionProvider,
  ModelProvider,
} from './model-provider';
import {
  ArtifactBuilder,
  ArtifactIntegrityValidator,
  ModelRegistry,
} from './artifact-builder';

// ---------------------------------------------------------------------------
// Training input
// ---------------------------------------------------------------------------

export interface TrainingOrchestratorInput {
  readonly dataset: PatternDataset;
  readonly configuration: TrainingConfiguration;
  readonly labelDefinition: TrainingLabelDefinition;
  readonly modelVersion: string;
  readonly targetHorizonBars: number;
}

// ---------------------------------------------------------------------------
// Training Orchestrator
// ---------------------------------------------------------------------------

export class TrainingOrchestrator {
  private readonly compatibilityGate =
    new DatasetCompatibilityGate();
  private readonly integrityValidator =
    new DatasetIntegrityValidator();
  private readonly splitEngine = new TemporalSplitEngine();
  private readonly leakageDetector = new LeakageDetector();
  private readonly featurePreparer = new FeaturePreparer();
  private readonly artifactBuilder = new ArtifactBuilder();
  private readonly artifactValidator =
    new ArtifactIntegrityValidator();
  private readonly registry = new ModelRegistry();

  /**
   * Execute the full training pipeline.
   * Transactional: if anything fails, no model is registered.
   */
  execute(
    input: TrainingOrchestratorInput,
  ): TrainingPipelineResult {
    const trainingRunId = `run-${Date.now()}-${input.modelVersion}`;
    const startedAt = new Date().toISOString();

    try {
      // ---------------------------------------------------------------
      // B — Compatibility Gate
      // ---------------------------------------------------------------
      const compat = this.compatibilityGate.validate(
        input.dataset,
      );

      if (!compat.compatible) {
        return this.failedResult(
          trainingRunId,
          startedAt,
          input,
          'VERSION_INCOMPATIBLE',
          `Compatibility gate failed: ${compat.violations.join('; ')}`,
        );
      }

      // ---------------------------------------------------------------
      // C — Integrity Validation
      // ---------------------------------------------------------------
      const allSamples = [
        ...input.dataset.train.samples,
        ...input.dataset.validation.samples,
        ...input.dataset.test.samples,
      ];

      const integrity =
        this.integrityValidator.validate(allSamples);

      if (!integrity.valid) {
        return this.failedResult(
          trainingRunId,
          startedAt,
          input,
          'DATASET_INVALID',
          `Integrity validation failed: ${integrity.invalidRecords} invalid, ${integrity.duplicateRecords} duplicates`,
        );
      }

      // ---------------------------------------------------------------
      // D — Temporal Split + Leakage
      // ---------------------------------------------------------------
      const split = this.splitEngine.split(
        allSamples,
        input.dataset.metadata.split.trainRatio,
        input.dataset.metadata.split.validationRatio,
        input.configuration.purgeWindowBars,
        input.configuration.embargoWindowBars,
      );

      const leakage = this.leakageDetector.detect(
        allSamples,
        split.trainIndices,
        split.validationIndices,
        split.testIndices,
        input.labelDefinition.lookaheadWindowBars,
      );

      if (!leakage.clean) {
        return this.failedResult(
          trainingRunId,
          startedAt,
          input,
          'LEAKAGE_DETECTED',
          `Leakage detected: ${leakage.violations.map((v) => v.detail).join('; ')}`,
        );
      }

      // ---------------------------------------------------------------
      // Minimum data checks
      // ---------------------------------------------------------------
      const trainSamples = split.trainIndices.map(
        (i) => allSamples[i],
      );

      if (
        trainSamples.length <
        input.configuration.minimumSamples
      ) {
        return this.failedResult(
          trainingRunId,
          startedAt,
          input,
          'INSUFFICIENT_DATA',
          `Training samples (${trainSamples.length}) below minimum (${input.configuration.minimumSamples})`,
        );
      }

      // ---------------------------------------------------------------
      // E/F — Feature + Label Preparation
      // ---------------------------------------------------------------
      const prepared = this.featurePreparer.prepare(
        trainSamples,
        input.labelDefinition,
        input.configuration.missingValuePolicy,
        input.configuration.normalizationEnabled,
        input.targetHorizonBars,
      );

      if (prepared.sampleCount === 0) {
        return this.failedResult(
          trainingRunId,
          startedAt,
          input,
          'INSUFFICIENT_DATA',
          'No usable training samples after feature preparation',
        );
      }

      // Check class distribution
      const classCounts = new Map<number, number>();
      for (const label of prepared.labels) {
        classCounts.set(label, (classCounts.get(label) ?? 0) + 1);
      }

      if (classCounts.size < 2) {
        return this.failedResult(
          trainingRunId,
          startedAt,
          input,
          'INSUFFICIENT_CLASSES',
          `Only ${classCounts.size} class(es) found — need at least 2`,
        );
      }

      for (const [cls, count] of classCounts) {
        if (count < input.configuration.minimumClassSamples) {
          return this.failedResult(
            trainingRunId,
            startedAt,
            input,
            'INSUFFICIENT_CLASSES',
            `Class ${cls} has only ${count} samples — minimum is ${input.configuration.minimumClassSamples}`,
          );
        }
      }

      // ---------------------------------------------------------------
      // H — Model Fit
      // ---------------------------------------------------------------
      const provider: ModelProvider =
        this.createProvider(input.configuration);

      const classWeights: Record<number, number> = {};
      if (input.configuration.classWeightStrategy === 'BALANCED') {
        const total = prepared.labels.length;
        for (const [cls, count] of classCounts) {
          classWeights[cls] = total / (classCounts.size * count);
        }
      }

      const fitResult = provider.fit(
        prepared.featureMatrix,
        prepared.labels,
        {
          seed: input.configuration.seed,
          maxIterations:
            input.configuration.maxIterations ?? 1000,
          convergenceThreshold:
            input.configuration.convergenceThreshold ?? 1e-6,
          regularizationStrength:
            input.configuration.regularizationStrength ?? 0.01,
          classWeights:
            Object.keys(classWeights).length > 0
              ? classWeights
              : null,
        },
      );

      // ---------------------------------------------------------------
      // I — Training Diagnostics
      // ---------------------------------------------------------------
      const classDistObj: Record<string, number> = {};
      for (const [cls, count] of classCounts) {
        classDistObj[String(cls)] = count;
      }

      const diagnostics: TrainingDiagnostics = Object.freeze({
        iterations: fitResult.iterations,
        converged: fitResult.converged,
        finalObjective: fitResult.finalObjective,
        trainingDurationMs: fitResult.durationMs,
        featureCount: prepared.featureCount,
        sampleCount: prepared.sampleCount,
        classDistribution: Object.freeze(classDistObj),
        missingFeatureDistribution: Object.freeze({}),
        rejectedRecordCount: prepared.rejectedCount,
        warnings: Object.freeze([]),
      });

      // ---------------------------------------------------------------
      // J — Artifact Build
      // ---------------------------------------------------------------
      const provenance: TrainingProvenance = Object.freeze({
        sourceDataset: input.dataset.metadata.datasetId,
        sourceDatasetHash: input.dataset.metadata.fingerprint,
        sourceSnapshotVersion:
          input.dataset.metadata.compatibility.snapshotVersion,
        sourceFeatureVocabulary:
          input.dataset.metadata.compatibility
            .featureVocabularyVersion,
        trainingCodeVersion: TRAINING_CONTRACT_VERSION,
        configurationHash: this.hashConfig(input.configuration),
        artifactHash: '',
        compatibility: Object.freeze(
          input.dataset.metadata.compatibility,
        ),
      });

      const artifact = this.artifactBuilder.build(
        provider,
        {
          modelVersion: input.modelVersion,
          modelFamily: input.configuration.modelFamily,
          algorithm: input.configuration.algorithm,
          featureCount: prepared.featureCount,
          featureNames: prepared.featureNames,
          labelDefinition: input.labelDefinition,
          configuration: input.configuration,
          provenance: {
            ...provenance,
            artifactHash: 'pending',
          },
          diagnostics,
        },
        prepared.scalerState ?? {},
      );

      // ---------------------------------------------------------------
      // K — Artifact Integrity
      // ---------------------------------------------------------------
      const integrityCheck =
        this.artifactValidator.validate(artifact);

      if (!integrityCheck.valid) {
        return this.failedResult(
          trainingRunId,
          startedAt,
          input,
          'ARTIFACT_INTEGRITY_FAILED',
          `Artifact integrity failed: ${integrityCheck.violations.join('; ')}`,
        );
      }

      // ---------------------------------------------------------------
      // K — Registry
      // ---------------------------------------------------------------
      const registryEntry = this.registry.register(
        input.modelVersion,
        trainingRunId,
        input.dataset.metadata.datasetId,
        input.dataset.metadata.compatibility.vectorVersion,
        artifact.integrityHash,
      );

      // ---------------------------------------------------------------
      // Compose TrainingRun
      // ---------------------------------------------------------------
      const datasetInfo: TrainingDatasetInfo = Object.freeze({
        totalRecords: allSamples.length,
        usableRecords: integrity.validRecords,
        rejectedRecords: integrity.invalidRecords,
        trainingRecords: split.trainIndices.length,
        validationRecords: split.validationIndices.length,
        reservedTestRecords: split.testIndices.length,
        classDistribution: Object.freeze(classDistObj),
        regimeDistribution: Object.freeze({}),
      });

      const trainingRun: TrainingRun = Object.freeze({
        trainingRunId,
        contractVersion: TRAINING_CONTRACT_VERSION,
        schemaVersion: TRAINING_SCHEMA_VERSION,
        datasetVersion: input.dataset.metadata.datasetId,
        modelType: input.configuration.algorithm,
        modelVersion: input.modelVersion,
        configurationVersion: TRAINING_CONFIG_VERSION,
        featureVectorVersion:
          input.dataset.metadata.compatibility.vectorVersion,
        featureVocabularyVersion:
          input.dataset.metadata.compatibility
            .featureVocabularyVersion,
        startedAt,
        completedAt: new Date().toISOString(),
        status: 'COMPLETED',
        failureReason: null,
        failureDetail: null,
        seed: input.configuration.seed,
        datasetInfo,
        configuration: input.configuration,
        labelDefinition: input.labelDefinition,
        diagnostics,
        provenance,
      });

      return Object.freeze({
        success: true,
        trainingRun,
        artifact,
        registryEntry,
        integrityValid: true,
        integrityViolations: Object.freeze([]),
      });
    } catch (error) {
      return this.failedResult(
        trainingRunId,
        startedAt,
        input,
        'MODEL_FIT_FAILED',
        `Unexpected error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Get the model registry for inspection.
   */
  getRegistry(): ModelRegistry {
    return this.registry;
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  private createProvider(
    config: TrainingConfiguration,
  ): ModelProvider {
    // Currently only logistic regression baseline
    return new LogisticRegressionProvider();
  }

  private failedResult(
    trainingRunId: string,
    startedAt: string,
    input: TrainingOrchestratorInput,
    reason: TrainingFailureReason,
    detail: string,
  ): TrainingPipelineResult {
    const emptyDatasetInfo: TrainingDatasetInfo = Object.freeze({
      totalRecords: 0,
      usableRecords: 0,
      rejectedRecords: 0,
      trainingRecords: 0,
      validationRecords: 0,
      reservedTestRecords: 0,
      classDistribution: Object.freeze({}),
      regimeDistribution: Object.freeze({}),
    });

    const trainingRun: TrainingRun = Object.freeze({
      trainingRunId,
      contractVersion: TRAINING_CONTRACT_VERSION,
      schemaVersion: TRAINING_SCHEMA_VERSION,
      datasetVersion:
        input.dataset?.metadata?.datasetId ?? 'unknown',
      modelType: input.configuration.algorithm,
      modelVersion: input.modelVersion,
      configurationVersion: TRAINING_CONFIG_VERSION,
      featureVectorVersion:
        input.dataset?.metadata?.compatibility?.vectorVersion ??
        'unknown',
      featureVocabularyVersion:
        input.dataset?.metadata?.compatibility
          ?.featureVocabularyVersion ?? 'unknown',
      startedAt,
      completedAt: new Date().toISOString(),
      status: 'FAILED',
      failureReason: reason,
      failureDetail: detail,
      seed: input.configuration.seed,
      datasetInfo: emptyDatasetInfo,
      configuration: input.configuration,
      labelDefinition: input.labelDefinition,
      diagnostics: null,
      provenance: null,
    });

    return Object.freeze({
      success: false,
      trainingRun,
      artifact: null,
      registryEntry: null,
      integrityValid: false,
      integrityViolations: Object.freeze([detail]),
    });
  }

  private hashConfig(config: TrainingConfiguration): string {
    const json = JSON.stringify(config);
    let hash = 0x811c9dc5;
    for (let i = 0; i < json.length; i++) {
      hash ^= json.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }
}
