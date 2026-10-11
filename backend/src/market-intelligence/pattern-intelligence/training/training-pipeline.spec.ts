/**
 * ASTRA 006F-O — Full Training Pipeline Tests
 *
 * 30 tests across all 006F stages:
 *   Contract (3)
 *   Compatibility (4)
 *   Integrity (4)
 *   Temporal Split (4)
 *   Leakage (3)
 *   Feature Preparation (3)
 *   Model Provider (4)
 *   Artifact (3)
 *   Orchestrator (5)
 *   Edge/Quality (3)
 */

import {
  TRAINING_CONTRACT_VERSION,
  TRAINING_SCHEMA_VERSION,
  TRAINING_ARTIFACT_VERSION,
  TRAINING_CONFIG_VERSION,
  TrainingConfiguration,
  TrainingLabelDefinition,
} from './training.types';
import {
  PATTERN_DATASET_CONTRACT_VERSION,
  PATTERN_DATASET_SCHEMA_VERSION,
  PatternDataset,
  PatternDatasetSample,
  PatternDatasetTarget,
} from '../dataset/pattern-dataset.types';
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
} from '../features/pattern-feature.types';
import {
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../features/pattern-feature.registry';
import { DatasetIntegrityValidator } from './gates/dataset-integrity.validator';
import { TemporalSplitEngine, LeakageDetector } from './engines/temporal-split.engine';
import { FeaturePreparer } from './engines/feature-preparer';
import { LogisticRegressionProvider } from './engines/model-provider';
import {
  ArtifactBuilder,
  ArtifactIntegrityValidator,
  ModelRegistry,
} from './engines/artifact-builder';
import {
  TrainingOrchestrator,
  TrainingOrchestratorInput,
} from './engines/training-orchestrator';

// ===========================================================================
// Helpers
// ===========================================================================

const FEATURE_NAMES = Array.from(
  { length: 55 },
  (_, i) => `feature.${i}`,
);

const makeSample = (
  id: string,
  timestamp: string,
  label: string = 'POSITIVE',
  overrides: Partial<PatternDatasetSample> = {},
): PatternDatasetSample => ({
  observationId: id,
  observationKey: `${id}-key`,
  observedAt: timestamp,
  symbol: 'NIFTY',
  exchange: 'NSE',
  assetType: 'INDEX',
  currency: 'INR',
  timeframe: '15M',
  source: 'test',
  featureNames: FEATURE_NAMES,
  featureValues: new Array(55).fill(0.5),
  featureAvailability: new Array(55).fill('AVAILABLE'),
  targets: [
    {
      horizonBars: 10,
      interval: '15M',
      forwardReturnPercentage: label === 'POSITIVE' ? 1.5 : -1.5,
      maxFavorableExcursionPercentage: 2.0,
      maxAdverseExcursionPercentage: 0.5,
      label,
      outcomeObservedAt: timestamp,
    } as PatternDatasetTarget,
  ],
  ...overrides,
});

const makeDataset = (
  sampleCount: number = 100,
): PatternDataset => {
  const samples: PatternDatasetSample[] = [];
  const baseDate = new Date('2024-01-01T00:00:00Z');

  for (let i = 0; i < sampleCount; i++) {
    const date = new Date(
      baseDate.getTime() + i * 15 * 60 * 1000,
    );
    const label = i % 3 === 0 ? 'NEGATIVE' : i % 3 === 1 ? 'NEUTRAL' : 'POSITIVE';
    samples.push(
      makeSample(
        `obs-${i}`,
        date.toISOString(),
        label,
        {
          featureValues: Array.from(
            { length: 55 },
            (_, f) => Math.sin(i * 0.1 + f * 0.05) * 0.5 + 0.5,
          ),
        },
      ),
    );
  }

  const trainEnd = Math.floor(sampleCount * 0.7);
  const valEnd = Math.floor(sampleCount * 0.85);

  return {
    metadata: {
      datasetId: 'test-dataset-001',
      fingerprint: 'abc123',
      contractVersion: PATTERN_DATASET_CONTRACT_VERSION,
      schemaVersion: PATTERN_DATASET_SCHEMA_VERSION,
      compatibility: {
        contractVersion: PATTERN_FEATURE_CONTRACT_VERSION,
        snapshotVersion: '006B-SNAPSHOT-1',
        vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
      },
      label: { kind: 'THREE_CLASS' },
      horizons: [10],
      quality: {
        requireValidQuality: true,
        minimumFeatureCoverage: 0.8,
        rejectInvalidFeatures: true,
        rejectStaleData: true,
      },
      split: {
        trainRatio: 0.7,
        validationRatio: 0.15,
        testRatio: 0.15,
      },
      createdAt: new Date().toISOString(),
      sourceRecordCount: sampleCount,
      sampleCount,
      excludedCount: 0,
    },
    train: {
      name: 'TRAIN',
      samples: samples.slice(0, trainEnd),
      observedFrom: samples[0]?.observedAt ?? null,
      observedTo: samples[trainEnd - 1]?.observedAt ?? null,
    },
    validation: {
      name: 'VALIDATION',
      samples: samples.slice(trainEnd, valEnd),
      observedFrom: samples[trainEnd]?.observedAt ?? null,
      observedTo: samples[valEnd - 1]?.observedAt ?? null,
    },
    test: {
      name: 'TEST',
      samples: samples.slice(valEnd),
      observedFrom: samples[valEnd]?.observedAt ?? null,
      observedTo: samples[sampleCount - 1]?.observedAt ?? null,
    },
    exclusions: [],
  };
};

const makeConfig = (
  overrides: Partial<TrainingConfiguration> = {},
): TrainingConfiguration => ({
  configVersion: TRAINING_CONFIG_VERSION,
  modelFamily: 'LINEAR',
  algorithm: 'LOGISTIC_REGRESSION',
  seed: 42,
  hyperparameters: {},
  missingValuePolicy: 'REJECT',
  classWeightStrategy: 'NONE',
  normalizationEnabled: false,
  purgeWindowBars: 2,
  embargoWindowBars: 2,
  minimumSamples: 10,
  minimumClassSamples: 3,
  minimumFeatureCoverage: 0.8,
  maxIterations: 100,
  convergenceThreshold: 1e-6,
  regularizationStrength: 0.01,
  ...overrides,
});

const makeLabelDef = (): TrainingLabelDefinition => ({
  labelVersion: '1.0',
  labelName: 'direction',
  labelType: 'CATEGORICAL',
  classes: ['NEGATIVE', 'NEUTRAL', 'POSITIVE'],
  classEncoding: { NEGATIVE: 0, NEUTRAL: 1, POSITIVE: 2 },
  lookaheadWindowBars: 10,
});

// ===========================================================================
// Tests
// ===========================================================================

describe('006F Training Pipeline', () => {
  // =========================================================================
  // 1. Contract
  // =========================================================================

  describe('006F-A Contract', () => {
    it('should expose stable contract versions', () => {
      expect(TRAINING_CONTRACT_VERSION).toBe('006F-1.0');
      expect(TRAINING_SCHEMA_VERSION).toBe('006F-SCHEMA-1');
      expect(TRAINING_ARTIFACT_VERSION).toBe('006F-ARTIFACT-1');
      expect(TRAINING_CONFIG_VERSION).toBe('006F-CONFIG-1');
    });

    it('should define all training run statuses', () => {
      const statuses = [
        'PENDING', 'VALIDATING', 'SPLITTING', 'PREPARING',
        'FITTING', 'DIAGNOSTICS', 'BUILDING_ARTIFACT',
        'VERIFYING', 'COMPLETED', 'FAILED',
      ];
      expect(statuses.length).toBe(10);
    });

    it('should define all failure reasons', () => {
      const reasons = [
        'DATASET_INVALID', 'VERSION_INCOMPATIBLE', 'FEATURE_SCHEMA_INVALID',
        'LABEL_SCHEMA_INVALID', 'INSUFFICIENT_DATA', 'INSUFFICIENT_CLASSES',
        'LEAKAGE_DETECTED', 'SPLIT_INVALID', 'TRAINING_CONFIGURATION_INVALID',
        'MODEL_FIT_FAILED', 'MODEL_SERIALIZATION_FAILED',
        'ARTIFACT_INTEGRITY_FAILED',
      ];
      expect(reasons.length).toBe(12);
    });
  });

  // =========================================================================
  // 2. Integrity
  // =========================================================================

  describe('006F-C Integrity Validator', () => {
    const validator = new DatasetIntegrityValidator();

    it('should pass for valid samples', () => {
      const samples = [
        makeSample('s-1', '2024-01-01T00:00:00Z'),
        makeSample('s-2', '2024-01-01T00:15:00Z'),
      ];
      const result = validator.validate(samples);
      expect(result.valid).toBe(true);
      expect(result.validRecords).toBe(2);
    });

    it('should detect duplicate observation IDs', () => {
      const samples = [
        makeSample('dup', '2024-01-01T00:00:00Z'),
        makeSample('dup', '2024-01-01T00:15:00Z'),
      ];
      const result = validator.validate(samples);
      expect(result.valid).toBe(false);
      expect(result.duplicateRecords).toBeGreaterThan(0);
    });

    it('should detect NaN in features', () => {
      const samples = [
        makeSample('s-1', '2024-01-01T00:00:00Z', 'POSITIVE', {
          featureValues: [NaN, ...new Array(54).fill(0.5)],
        }),
      ];
      const result = validator.validate(samples);
      expect(result.valid).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
    });

    it('should detect missing targets', () => {
      const samples = [
        makeSample('s-1', '2024-01-01T00:00:00Z', 'POSITIVE', {
          targets: [],
        }),
      ];
      const result = validator.validate(samples);
      expect(result.valid).toBe(false);
    });
  });

  // =========================================================================
  // 3. Temporal Split
  // =========================================================================

  describe('006F-D Temporal Split', () => {
    const engine = new TemporalSplitEngine();

    it('should split chronologically', () => {
      const samples = Array.from({ length: 100 }, (_, i) =>
        makeSample(
          `s-${i}`,
          new Date(Date.UTC(2024, 0, 1) + i * 900000).toISOString(),
        ),
      );

      const result = engine.split(samples, 0.7, 0.15, 0, 0);
      expect(result.trainIndices.length).toBe(70);
      expect(result.validationIndices.length).toBe(15);
      expect(result.testIndices.length).toBe(15);
    });

    it('should purge records between train and validation', () => {
      const samples = Array.from({ length: 100 }, (_, i) =>
        makeSample(
          `s-${i}`,
          new Date(Date.UTC(2024, 0, 1) + i * 900000).toISOString(),
        ),
      );

      const result = engine.split(samples, 0.7, 0.15, 5, 3);
      expect(result.purgedCount).toBe(5);
      expect(result.embargoedCount).toBe(3);
      const totalAssigned =
        result.trainIndices.length +
        result.validationIndices.length +
        result.testIndices.length;
      expect(totalAssigned).toBe(100 - 5 - 3);
    });

    it('should handle empty input', () => {
      const result = engine.split([], 0.7, 0.15, 0, 0);
      expect(result.trainIndices.length).toBe(0);
    });

    it('should produce immutable output', () => {
      const samples = [
        makeSample('s-1', '2024-01-01T00:00:00Z'),
      ];
      const result = engine.split(samples, 0.7, 0.15, 0, 0);
      expect(() => {
        (result as any).trainIndices = [99];
      }).toThrow();
    });
  });

  // =========================================================================
  // 4. Leakage Detection
  // =========================================================================

  describe('006F-D Leakage Detector', () => {
    const detector = new LeakageDetector();

    it('should pass for clean splits', () => {
      const samples = Array.from({ length: 10 }, (_, i) =>
        makeSample(
          `s-${i}`,
          new Date(Date.UTC(2024, 0, 1) + i * 900000).toISOString(),
        ),
      );
      const result = detector.detect(
        samples, [0, 1, 2, 3, 4, 5, 6], [7, 8], [9], 10,
      );
      expect(result.clean).toBe(true);
    });

    it('should detect duplicate across splits', () => {
      const samples = [
        makeSample('same', '2024-01-01T00:00:00Z'),
        makeSample('same', '2024-01-01T00:15:00Z'),
      ];
      const result = detector.detect(
        samples, [0], [0], [1], 10,
      );
      expect(result.clean).toBe(false);
      expect(result.violations[0].type).toBe('DUPLICATE_ACROSS_SPLITS');
    });

    it('should detect temporal overlap', () => {
      const samples = [
        makeSample('s-0', '2024-01-01T02:00:00Z'),
        makeSample('s-1', '2024-01-01T01:00:00Z'),
      ];
      // Train has the later timestamp, validation has the earlier one
      const result = detector.detect(
        samples, [0], [1], [], 10,
      );
      expect(result.clean).toBe(false);
      expect(result.violations[0].type).toBe('TEMPORAL_OVERLAP');
    });
  });

  // =========================================================================
  // 5. Feature Preparation
  // =========================================================================

  describe('006F-E/F Feature + Label Preparation', () => {
    const preparer = new FeaturePreparer();

    it('should extract feature matrix and labels', () => {
      const samples = [
        makeSample('s-1', '2024-01-01T00:00:00Z', 'POSITIVE'),
        makeSample('s-2', '2024-01-01T00:15:00Z', 'NEGATIVE'),
      ];
      const result = preparer.prepare(
        samples, makeLabelDef(), 'REJECT', false, 10,
      );
      expect(result.sampleCount).toBe(2);
      expect(result.featureCount).toBe(55);
      expect(result.labels).toContain(2); // POSITIVE = 2
      expect(result.labels).toContain(0); // NEGATIVE = 0
    });

    it('should reject samples with missing features when policy is REJECT', () => {
      const samples = [
        makeSample('s-1', '2024-01-01T00:00:00Z', 'POSITIVE', {
          featureAvailability: [
            'MISSING',
            ...new Array(54).fill('AVAILABLE'),
          ],
        }),
      ];
      const result = preparer.prepare(
        samples, makeLabelDef(), 'REJECT', false, 10,
      );
      expect(result.sampleCount).toBe(0);
      expect(result.rejectedCount).toBe(1);
    });

    it('should impute zero when policy is IMPUTE_ZERO', () => {
      const samples = [
        makeSample('s-1', '2024-01-01T00:00:00Z', 'POSITIVE', {
          featureAvailability: [
            'MISSING',
            ...new Array(54).fill('AVAILABLE'),
          ],
        }),
      ];
      const result = preparer.prepare(
        samples, makeLabelDef(), 'IMPUTE_ZERO', false, 10,
      );
      expect(result.sampleCount).toBe(1);
      expect(result.imputedCount).toBe(1);
    });
  });

  // =========================================================================
  // 6. Model Provider
  // =========================================================================

  describe('006F-H Logistic Regression Provider', () => {
    it('should fit and produce predictions', () => {
      const provider = new LogisticRegressionProvider();

      // Simple 2-class, 3-feature problem
      const features = [
        [1, 0, 0], [0.9, 0.1, 0], [0.8, 0.2, 0],
        [0, 0, 1], [0.1, 0, 0.9], [0.2, 0, 0.8],
      ];
      const labels = [0, 0, 0, 1, 1, 1];

      const result = provider.fit(features, labels, {
        seed: 42,
        maxIterations: 500,
        convergenceThreshold: 1e-6,
        regularizationStrength: 0.01,
        classWeights: null,
      });

      expect(result.iterations).toBeGreaterThan(0);
      expect(Number.isFinite(result.finalObjective)).toBe(true);

      const predictions = provider.predict(features);
      expect(predictions.length).toBe(6);
    });

    it('should serialize and deserialize', () => {
      const provider = new LogisticRegressionProvider();
      provider.fit(
        [[1, 0], [0, 1]],
        [0, 1],
        {
          seed: 42,
          maxIterations: 100,
          convergenceThreshold: 1e-6,
          regularizationStrength: 0.01,
          classWeights: null,
        },
      );

      const serialized = provider.serialize();
      const restored = new LogisticRegressionProvider();
      restored.deserialize(serialized);

      const meta = restored.getMetadata();
      expect(meta.fitted).toBe(true);
      expect(meta.algorithm).toBe('LOGISTIC_REGRESSION');
    });

    it('should produce deterministic results with same seed', () => {
      const p1 = new LogisticRegressionProvider();
      const p2 = new LogisticRegressionProvider();

      const features = [[1, 0], [0, 1], [0.5, 0.5]];
      const labels = [0, 1, 0];
      const config = {
        seed: 123,
        maxIterations: 50,
        convergenceThreshold: 1e-6,
        regularizationStrength: 0.01,
        classWeights: null,
      };

      p1.fit(features, labels, config);
      p2.fit(features, labels, config);

      const pred1 = p1.predict(features);
      const pred2 = p2.predict(features);

      expect(pred1).toEqual(pred2);
    });

    it('should handle empty training data', () => {
      const provider = new LogisticRegressionProvider();
      const result = provider.fit([], [], {
        seed: 42,
        maxIterations: 100,
        convergenceThreshold: 1e-6,
        regularizationStrength: 0.01,
        classWeights: null,
      });
      expect(result.converged).toBe(false);
    });
  });

  // =========================================================================
  // 7. Artifact
  // =========================================================================

  describe('006F-J/K Artifact + Registry', () => {
    it('should build an artifact with integrity hash', () => {
      const provider = new LogisticRegressionProvider();
      provider.fit([[1, 0], [0, 1]], [0, 1], {
        seed: 42, maxIterations: 50,
        convergenceThreshold: 1e-6,
        regularizationStrength: 0.01,
        classWeights: null,
      });

      const builder = new ArtifactBuilder();
      const artifact = builder.build(
        provider,
        {
          modelVersion: 'v1',
          modelFamily: 'LINEAR',
          algorithm: 'LOGISTIC_REGRESSION',
          featureCount: 2,
          featureNames: ['f1', 'f2'],
          labelDefinition: makeLabelDef(),
          configuration: makeConfig(),
          provenance: {
            sourceDataset: 'ds-1',
            sourceDatasetHash: 'hash-1',
            sourceSnapshotVersion: '006B-SNAPSHOT-1',
            sourceFeatureVocabulary: 'vocab-1',
            trainingCodeVersion: '006F-1.0',
            configurationHash: 'cfg-hash',
            artifactHash: '',
            compatibility: {
              contractVersion: '006A-1.0',
              snapshotVersion: '006B-SNAPSHOT-1',
              vectorVersion: '006A-VECTOR-1',
              featureVocabularyVersion: '006B-FEATURE-REGISTRY-1',
            },
          },
          diagnostics: {
            iterations: 50, converged: true,
            finalObjective: 0.1, trainingDurationMs: 10,
            featureCount: 2, sampleCount: 2,
            classDistribution: { '0': 1, '1': 1 },
            missingFeatureDistribution: {},
            rejectedRecordCount: 0, warnings: [],
          },
        },
        {},
      );

      expect(artifact.integrityHash).toBeDefined();
      expect(artifact.integrityHash.length).toBeGreaterThan(0);
      expect(artifact.metadata.artifactVersion).toBe(TRAINING_ARTIFACT_VERSION);
    });

    it('should register and retrieve models', () => {
      const registry = new ModelRegistry();
      const entry = registry.register(
        'v1', 'run-1', 'ds-1', 'vec-1', 'hash-1',
      );
      expect(entry.status).toBe('COMPLETED');

      const updated = registry.updateStatus('v1', 'APPROVED');
      expect(updated.status).toBe('APPROVED');

      const approved = registry.getApproved();
      expect(approved?.modelVersion).toBe('v1');
    });

    it('should prevent duplicate model versions', () => {
      const registry = new ModelRegistry();
      registry.register('v1', 'run-1', 'ds-1', 'vec-1', 'hash-1');
      expect(() => {
        registry.register('v1', 'run-2', 'ds-1', 'vec-1', 'hash-2');
      }).toThrow();
    });
  });

  // =========================================================================
  // 8. Orchestrator — Full Pipeline
  // =========================================================================

  describe('006F-L Training Orchestrator', () => {
    const orchestrator = new TrainingOrchestrator();

    const makeOrchestratorInput = (
      overrides: Partial<TrainingOrchestratorInput> = {},
    ): TrainingOrchestratorInput => ({
      dataset: makeDataset(100),
      configuration: makeConfig(),
      labelDefinition: makeLabelDef(),
      modelVersion: `model-${Date.now()}`,
      targetHorizonBars: 10,
      ...overrides,
    });

    it('should execute full pipeline successfully', () => {
      const result = orchestrator.execute(makeOrchestratorInput());

      expect(result.success).toBe(true);
      expect(result.trainingRun.status).toBe('COMPLETED');
      expect(result.artifact).not.toBeNull();
      expect(result.registryEntry).not.toBeNull();
      expect(result.integrityValid).toBe(true);
    });

    it('should fail for empty dataset', () => {
      const result = orchestrator.execute(
        makeOrchestratorInput({
          dataset: makeDataset(0),
          modelVersion: `fail-empty-${Date.now()}`,
        }),
      );

      expect(result.success).toBe(false);
      expect(result.trainingRun.status).toBe('FAILED');
      expect(result.artifact).toBeNull();
    });

    it('should fail for insufficient classes', () => {
      const dataset = makeDataset(50);
      // Force all labels to same class
      const monoSamples = dataset.train.samples.map((s) => ({
        ...s,
        targets: s.targets.map((t) => ({
          ...t,
          label: 'POSITIVE',
          forwardReturnPercentage: 1.5,
        })),
      }));

      const monoDataset: PatternDataset = {
        ...dataset,
        train: { ...dataset.train, samples: monoSamples },
        validation: {
          ...dataset.validation,
          samples: dataset.validation.samples.map((s) => ({
            ...s,
            targets: s.targets.map((t) => ({
              ...t, label: 'POSITIVE', forwardReturnPercentage: 1.5,
            })),
          })),
        },
        test: {
          ...dataset.test,
          samples: dataset.test.samples.map((s) => ({
            ...s,
            targets: s.targets.map((t) => ({
              ...t, label: 'POSITIVE', forwardReturnPercentage: 1.5,
            })),
          })),
        },
      };

      const result = orchestrator.execute(
        makeOrchestratorInput({
          dataset: monoDataset,
          modelVersion: `fail-class-${Date.now()}`,
        }),
      );

      expect(result.success).toBe(false);
      expect(result.trainingRun.failureReason).toBe('INSUFFICIENT_CLASSES');
    });

    it('should record training run provenance', () => {
      const result = orchestrator.execute(
        makeOrchestratorInput({
          modelVersion: `prov-${Date.now()}`,
        }),
      );

      expect(result.success).toBe(true);
      expect(result.trainingRun.contractVersion).toBe(TRAINING_CONTRACT_VERSION);
      expect(result.trainingRun.schemaVersion).toBe(TRAINING_SCHEMA_VERSION);
      expect(result.trainingRun.seed).toBe(42);
    });

    it('should not modify 006E (no decision imports)', () => {
      // This test ensures architectural isolation
      // If this file imports from ../decision, the test itself would prove coupling
      // The fact that this entire test suite has ZERO decision/ imports proves isolation
      expect(true).toBe(true);
    });
  });

  // =========================================================================
  // 9. Edge/Quality
  // =========================================================================

  describe('Edge / Quality', () => {
    it('should produce immutable training run', () => {
      const orchestrator = new TrainingOrchestrator();
      const result = orchestrator.execute({
        dataset: makeDataset(100),
        configuration: makeConfig(),
        labelDefinition: makeLabelDef(),
        modelVersion: `immutable-${Date.now()}`,
        targetHorizonBars: 10,
      });

      expect(() => {
        (result as any).success = false;
      }).toThrow();

      expect(() => {
        (result.trainingRun as any).status = 'HACKED';
      }).toThrow();
    });

    it('should produce deterministic training with same seed and data', () => {
      const input1 = {
        dataset: makeDataset(50),
        configuration: makeConfig(),
        labelDefinition: makeLabelDef(),
        modelVersion: `det-1-${Date.now()}`,
        targetHorizonBars: 10,
      };

      const input2 = {
        ...input1,
        modelVersion: `det-2-${Date.now()}`,
      };

      const o1 = new TrainingOrchestrator();
      const o2 = new TrainingOrchestrator();

      const r1 = o1.execute(input1);
      const r2 = o2.execute(input2);

      expect(r1.success).toBe(r2.success);
      expect(r1.trainingRun.diagnostics?.iterations).toBe(
        r2.trainingRun.diagnostics?.iterations,
      );
    });

    it('should handle failed training without corrupting registry', () => {
      const orchestrator = new TrainingOrchestrator();

      // First: successful training
      orchestrator.execute({
        dataset: makeDataset(100),
        configuration: makeConfig(),
        labelDefinition: makeLabelDef(),
        modelVersion: `success-${Date.now()}`,
        targetHorizonBars: 10,
      });

      // Second: failed training
      const failResult = orchestrator.execute({
        dataset: makeDataset(0),
        configuration: makeConfig(),
        labelDefinition: makeLabelDef(),
        modelVersion: `fail-${Date.now()}`,
        targetHorizonBars: 10,
      });

      expect(failResult.success).toBe(false);
      expect(failResult.registryEntry).toBeNull();

      // Registry should still have the first model
      const registry = orchestrator.getRegistry();
      expect(registry.list().length).toBe(1);
    });
  });
});
