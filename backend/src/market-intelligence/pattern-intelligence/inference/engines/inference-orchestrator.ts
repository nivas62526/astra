/**
 * ASTRA 006H — Inference Orchestrator
 *
 * The central 006H engine. Coordinates all stages in sequence:
 *
 *   006H-B  Approved Model Resolver
 *   006H-C  Artifact Integrity Gate
 *   006H-D  Version Compatibility Gate
 *   006H-E  Feature Schema Gate
 *   006H-F  Snapshot Validation Gate
 *   006H-G  Feature Extraction
 *   006H-H  Canonical Ordering (enforced in extraction)
 *   006H-I  Missing/Invalid Feature Policy
 *   006H-J  Preprocessing Resolver
 *   006H-K  Preprocessing Application
 *   006H-L  Model Runtime
 *   006H-M  Prediction Normalization
 *   006H-N  Confidence Interpretation (preserved in normalization)
 *   006H-O  Output Validation
 *   006H-P  Evidence Builder
 *   006H-Q  Provenance Builder
 *   006H-R  Inference Quality Assessment
 *   006H-S  Safety Gate
 *   006H-T  006E Adapter
 *   006H-U  Result Registry
 *   006H-V  Observability (structured lifecycle events)
 *   006H-W  Failure/Recovery
 *   006H-X  Determinism (same input → same output)
 *   006H-Y  Concurrency safety (no shared mutable state per request)
 *
 * GOLDEN RULE:
 *   Model prediction is EVIDENCE, never AUTHORITY.
 *   006H says "MODEL → BULLISH EVIDENCE"
 *   006E decides "BULLISH | BEARISH | NEUTRAL | CONFLICTED | ..."
 */

import {
  INFERENCE_CONTRACT_VERSION,
  INFERENCE_RESULT_VERSION,
  InferenceConfiguration,
  InferenceError,
  InferenceFailureReason,
  InferenceLatency,
  InferenceResult,
  InferenceWarning,
} from '../inference.types';
import {
  ApprovedModelResolver,
  ArtifactIntegrityGate,
} from '../gates/artifact-integrity.gate';
import { VersionCompatibilityGate } from '../gates/version-compatibility.gate';
import { FeatureSchemaGate } from '../gates/feature-schema.gate';
import { SnapshotValidationGate } from '../gates/snapshot-validation.gate';
import { InferenceSafetyGate } from '../gates/inference-safety.gate';
import { FeatureExtractionEngine, SnapshotFeatureData } from './feature-extraction.engine';
import {
  PreprocessingResolver,
  PreprocessingEngine,
} from './preprocessing.engine';
import { ModelRuntime, PredictionNormalizer } from './prediction.engine';
import { OutputValidationEngine } from './output-validation.engine';
import { EvidenceBuilder } from './evidence-builder';
import { ProvenanceBuilder } from './provenance-builder';
import { InferenceQualityEngine } from './inference-quality.engine';
import {
  InferenceResultRegistry,
  buildInferenceKey,
} from '../registry/inference-result.registry';
import {
  ModelArtifact,
  ModelRegistryEntry,
} from '../../training/training.types';
import { ModelProvider } from '../../training/engines/model-provider';

// ---------------------------------------------------------------------------
// Orchestrator input
// ---------------------------------------------------------------------------

export interface InferenceOrchestratorInput {
  readonly requestId: string;
  readonly observationId: string;
  readonly modelVersion: string;
  readonly artifactVersion: string;
  readonly source: string;
  readonly traceId?: string;

  /** Snapshot feature data */
  readonly snapshotFeatures: SnapshotFeatureData;

  /** Snapshot reference for version/identity validation */
  readonly snapshotRef: {
    readonly snapshotVersion: string;
    readonly contractVersion: string;
    readonly vectorVersion: string;
    readonly featureVocabularyVersion: string;
    readonly timestamp: string;
    readonly symbol: string;
    readonly exchange: string;
    readonly assetType: string;
    readonly currency: string;
    readonly timeframe: string;
  };

  /** Snapshot quality string ('FULL', 'DEGRADED', 'INVALID', etc.) */
  readonly snapshotQuality?: string;

  /** Evaluation version from 006G (for provenance) */
  readonly evaluationVersion: string;

  /** Model reliability from evaluation artifact */
  readonly modelReliability?: number;

  /** Injectable time for deterministic testing */
  readonly nowMs?: number;
}

// ---------------------------------------------------------------------------
// Orchestrator dependencies
// ---------------------------------------------------------------------------

export interface InferenceOrchestratorDependencies {
  readonly registryEntries: readonly ModelRegistryEntry[];
  readonly artifacts: ReadonlyMap<string, ModelArtifact>;
  readonly modelProviderFactory: (artifact: ModelArtifact) => ModelProvider;
  readonly config: InferenceConfiguration;
  readonly registry?: InferenceResultRegistry;
}

// ---------------------------------------------------------------------------
// Observability event types
// ---------------------------------------------------------------------------

export const INFERENCE_LIFECYCLE_EVENTS = [
  'INFERENCE_STARTED',
  'MODEL_RESOLVED',
  'ARTIFACT_VERIFIED',
  'VERSION_VERIFIED',
  'SNAPSHOT_VALIDATED',
  'FEATURES_VALIDATED',
  'PREPROCESSING_APPLIED',
  'PREDICTION_COMPLETED',
  'OUTPUT_VALIDATED',
  'EVIDENCE_BUILT',
  'INFERENCE_COMPLETED',
  'INFERENCE_FAILED',
] as const;

export type InferenceLifecycleEvent =
  (typeof INFERENCE_LIFECYCLE_EVENTS)[number];

export type InferenceEventCallback = (
  event: InferenceLifecycleEvent,
  detail?: Record<string, unknown>,
) => void;

// ---------------------------------------------------------------------------
// Inference Orchestrator
// ---------------------------------------------------------------------------

export class InferenceOrchestrator {
  private readonly modelResolver = new ApprovedModelResolver();
  private readonly artifactGate = new ArtifactIntegrityGate();
  private readonly versionGate = new VersionCompatibilityGate();
  private readonly featureSchemaGate = new FeatureSchemaGate();
  private readonly snapshotGate = new SnapshotValidationGate();
  private readonly safetyGate = new InferenceSafetyGate();
  private readonly featureExtractor = new FeatureExtractionEngine();
  private readonly preprocessingResolver = new PreprocessingResolver();
  private readonly preprocessingEngine = new PreprocessingEngine();
  private readonly modelRuntime = new ModelRuntime();
  private readonly predictionNormalizer = new PredictionNormalizer();
  private readonly outputValidator = new OutputValidationEngine();
  private readonly evidenceBuilder = new EvidenceBuilder();
  private readonly provenanceBuilder = new ProvenanceBuilder();
  private readonly qualityEngine = new InferenceQualityEngine();

  /**
   * Run the complete 006H inference pipeline.
   *
   * Concurrency safe: all per-request state is local to this call.
   */
  run(
    input: InferenceOrchestratorInput,
    deps: InferenceOrchestratorDependencies,
    onEvent?: InferenceEventCallback,
  ): InferenceResult {
    const startMs = Date.now();
    const nowMs = input.nowMs ?? startMs;
    const inferenceId = this.generateId();
    const warnings: InferenceWarning[] = [];

    const emit = (
      event: InferenceLifecycleEvent,
      detail?: Record<string, unknown>,
    ) => {
      onEvent?.(event, detail);
    };

    emit('INFERENCE_STARTED', {
      inferenceId,
      requestId: input.requestId,
      observationId: input.observationId,
      modelVersion: input.modelVersion,
    });

    // Latency tracking
    let modelResolutionMs = 0;
    let artifactLoadMs = 0;
    let featurePreparationMs = 0;
    let preprocessingMs = 0;
    let predictionMs = 0;
    let validationMs = 0;

    // =========================================================================
    // 006H-B — Approved Model Resolver
    // =========================================================================

    let t = Date.now();
    const modelRef = {
      modelVersion: input.modelVersion,
      artifactVersion: input.artifactVersion,
    };

    const resolution = this.modelResolver.resolve(
      modelRef,
      deps.registryEntries,
      deps.artifacts,
    );

    modelResolutionMs = Date.now() - t;

    if (!resolution.resolved || !resolution.artifact) {
      return this.buildFailure(
        inferenceId,
        input,
        resolution.failureReason as InferenceFailureReason ?? 'MODEL_NOT_FOUND',
        `Model resolution failed: ${resolution.failureReason}`,
        'MODEL_RESOLVER',
        false,
        warnings,
        { modelResolutionMs, artifactLoadMs: 0, featurePreparationMs: 0, preprocessingMs: 0, predictionMs: 0, validationMs: 0 },
        startMs,
        nowMs,
        deps,
        onEvent,
      );
    }

    const artifact = resolution.artifact;
    emit('MODEL_RESOLVED', { modelVersion: input.modelVersion });

    // =========================================================================
    // 006H-C — Artifact Integrity Gate
    // =========================================================================

    t = Date.now();
    const integrityResult = this.artifactGate.verify(artifact);
    artifactLoadMs = Date.now() - t;

    if (!integrityResult.valid) {
      return this.buildFailure(
        inferenceId, input, 'ARTIFACT_CORRUPTED',
        `Artifact integrity failed: ${integrityResult.reason}`,
        'ARTIFACT_INTEGRITY',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs: 0, preprocessingMs: 0, predictionMs: 0, validationMs: 0 },
        startMs, nowMs, deps, onEvent,
      );
    }

    emit('ARTIFACT_VERIFIED', { storedHash: integrityResult.storedHash });

    // =========================================================================
    // 006H-D — Version Compatibility Gate
    // =========================================================================

    t = Date.now();
    const versionResult = this.versionGate.validate(artifact, input.snapshotRef);
    validationMs += Date.now() - t;

    if (!versionResult.compatible) {
      return this.buildFailure(
        inferenceId, input, 'VERSION_INCOMPATIBLE',
        `Version incompatible: ${versionResult.violations.join('; ')}`,
        'VERSION_GATE',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs: 0, preprocessingMs: 0, predictionMs: 0, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    emit('VERSION_VERIFIED', { checkedVersions: versionResult.checkedVersions });

    // =========================================================================
    // 006H-F — Snapshot Validation Gate
    // =========================================================================

    t = Date.now();
    const snapshotResult = this.snapshotGate.validate(
      input.snapshotRef,
      input.snapshotQuality ?? null,
      deps.config,
      nowMs,
    );
    validationMs += Date.now() - t;

    if (!snapshotResult.valid) {
      const isFuture = snapshotResult.violations.some(v =>
        v.includes('FUTURE_DATA_DETECTED'),
      );
      return this.buildFailure(
        inferenceId, input,
        isFuture ? 'FUTURE_DATA_DETECTED' : 'SNAPSHOT_INVALID',
        `Snapshot invalid: ${snapshotResult.violations.join('; ')}`,
        'SNAPSHOT_GATE',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs: 0, preprocessingMs: 0, predictionMs: 0, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    if (snapshotResult.freshness === 'STALE_WARNING') {
      warnings.push({
        code: 'SNAPSHOT_STALE_WARNING',
        message: `Snapshot is ${snapshotResult.staleDeltaMs}ms old (stale warning threshold exceeded)`,
        stage: 'SNAPSHOT_GATE',
      });
    }

    emit('SNAPSHOT_VALIDATED', {
      freshness: snapshotResult.freshness,
      staleDeltaMs: snapshotResult.staleDeltaMs,
    });

    // =========================================================================
    // 006H-G/H — Feature Extraction + Canonical Ordering
    // =========================================================================

    t = Date.now();
    const extractionResult = this.featureExtractor.extract(input.snapshotFeatures);
    featurePreparationMs = Date.now() - t;

    if (!extractionResult.success || !extractionResult.vector) {
      return this.buildFailure(
        inferenceId, input, 'FEATURE_SCHEMA_INVALID',
        `Feature extraction failed: ${extractionResult.violations.join('; ')}`,
        'FEATURE_EXTRACTION',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs: 0, predictionMs: 0, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    const vector = extractionResult.vector;

    // 006H-E — Feature Schema Gate
    t = Date.now();
    const featureSchemaResult = this.featureSchemaGate.validate(
      vector.names,
      vector.values.map(v => v ?? NaN),
      vector.availability,
    );
    validationMs += Date.now() - t;

    if (!featureSchemaResult.valid) {
      return this.buildFailure(
        inferenceId, input, 'FEATURE_SCHEMA_INVALID',
        `Feature schema invalid: ${featureSchemaResult.violations.join('; ')}`,
        'FEATURE_SCHEMA_GATE',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs: 0, predictionMs: 0, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    emit('FEATURES_VALIDATED', {
      featureCount: featureSchemaResult.featureCount,
      missingCount: featureSchemaResult.missingFeatureCount,
      invalidCount: featureSchemaResult.invalidFeatureCount,
    });

    // =========================================================================
    // 006H-J/K — Preprocessing Resolver + Application
    // =========================================================================

    t = Date.now();
    const preprocessingParams = this.preprocessingResolver.resolve(
      artifact.preprocessing,
      { featureCount: artifact.metadata.featureCount, featureNames: artifact.metadata.featureNames },
    );

    if (!preprocessingParams) {
      return this.buildFailure(
        inferenceId, input, 'PREPROCESSING_INVALID',
        'Failed to resolve preprocessing parameters from artifact',
        'PREPROCESSING_RESOLVER',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs: 0, predictionMs: 0, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    const paramViolations = this.preprocessingResolver.validateParameters(preprocessingParams);
    if (paramViolations.length > 0) {
      return this.buildFailure(
        inferenceId, input, 'PREPROCESSING_INVALID',
        `Preprocessing parameters invalid: ${paramViolations.join('; ')}`,
        'PREPROCESSING_RESOLVER',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs: 0, predictionMs: 0, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    const preprocessResult = this.preprocessingEngine.apply(vector, preprocessingParams);
    preprocessingMs = Date.now() - t;

    if (!preprocessResult.success || !preprocessResult.modelInputVector) {
      return this.buildFailure(
        inferenceId, input, 'PREPROCESSING_INVALID',
        `Preprocessing failed: ${preprocessResult.violations.join('; ')}`,
        'PREPROCESSING_ENGINE',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs, predictionMs: 0, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    emit('PREPROCESSING_APPLIED', {
      imputedCount: preprocessResult.imputedCount,
      maskedCount: preprocessResult.maskedCount,
      preprocessingHash: preprocessResult.preprocessingHash,
    });

    // =========================================================================
    // 006H-R — Inference Quality Assessment (before prediction)
    // =========================================================================

    const quality = this.qualityEngine.calculate({
      snapshotValidation: snapshotResult,
      featureSchema: featureSchemaResult,
      preprocessingIntact: preprocessResult.success,
      modelIntact: integrityResult.valid,
      versionsCompatible: versionResult.compatible,
      maxMissingAllowed: deps.config.maxMissingFeaturesAllowed,
      imputedCount: preprocessResult.imputedCount,
    });

    // =========================================================================
    // 006H-L — Model Runtime
    // =========================================================================

    t = Date.now();
    const provider = deps.modelProviderFactory(artifact);
    const runtimeResult = this.modelRuntime.predict(
      artifact,
      provider,
      preprocessResult.modelInputVector,
    );
    predictionMs = Date.now() - t;

    if (!runtimeResult.success || !runtimeResult.raw) {
      return this.buildFailure(
        inferenceId, input, 'MODEL_PREDICTION_FAILED',
        `Model prediction failed: ${runtimeResult.violations.join('; ')}`,
        'MODEL_RUNTIME',
        true, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs, predictionMs, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    // =========================================================================
    // 006H-M — Prediction Normalization
    // =========================================================================

    const prediction = this.predictionNormalizer.normalize(
      runtimeResult.raw,
      artifact,
      deps.config.defaultConfidenceSemantics,
    );

    emit('PREDICTION_COMPLETED', {
      predictedClass: prediction.predictedClass,
      predictedLabel: prediction.predictedLabel,
      modelScore: prediction.modelScore,
    });

    // =========================================================================
    // 006H-O — Output Validation
    // =========================================================================

    t = Date.now();
    const outputResult = this.outputValidator.validate(prediction);
    validationMs += Date.now() - t;

    if (!outputResult.valid) {
      return this.buildFailure(
        inferenceId, input, 'MODEL_OUTPUT_INVALID',
        `Invalid model output: ${outputResult.violations.join('; ')}`,
        'OUTPUT_VALIDATION',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs, predictionMs, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    emit('OUTPUT_VALIDATED', { predictedLabel: prediction.predictedLabel });

    // =========================================================================
    // 006H-Q — Provenance Builder
    // =========================================================================

    const provenanceInput = {
      inferenceId,
      requestId: input.requestId,
      observationId: input.observationId,
      artifact,
      evaluationVersion: input.evaluationVersion,
      snapshotRef: input.snapshotRef,
      vector,
      preprocessing: preprocessResult,
      source: input.source,
      nowMs,
    };

    const provenance = this.provenanceBuilder.build(provenanceInput);
    const provenanceValidation = this.provenanceBuilder.validate(provenance);

    if (!provenanceValidation.valid) {
      return this.buildFailure(
        inferenceId, input, 'PROVENANCE_INVALID',
        `Provenance invalid: ${provenanceValidation.violations.join('; ')}`,
        'PROVENANCE_BUILDER',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs, predictionMs, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    // =========================================================================
    // 006H-P — Evidence Builder
    // =========================================================================

    const reliability = input.modelReliability ?? 0;
    const evidenceBuildResult = this.evidenceBuilder.build(
      prediction,
      quality,
      provenance.inferenceId,
      reliability,
      input.snapshotRef.timeframe,
      input.observationId,
      nowMs,
    );

    if (!evidenceBuildResult.success || !evidenceBuildResult.evidence) {
      return this.buildFailure(
        inferenceId, input, 'EVIDENCE_BUILD_FAILED',
        `Evidence build failed: ${evidenceBuildResult.violations.join('; ')}`,
        'EVIDENCE_BUILDER',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs, predictionMs, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    for (const warn of evidenceBuildResult.violations) {
      warnings.push({ code: 'EVIDENCE_WARNING', message: warn, stage: 'EVIDENCE_BUILDER' });
    }

    emit('EVIDENCE_BUILT', {
      direction: evidenceBuildResult.evidence.direction,
      strength: evidenceBuildResult.evidence.strength,
      confidence: evidenceBuildResult.evidence.confidence,
    });

    // =========================================================================
    // 006H-S — Inference Safety Gate
    // =========================================================================

    const safetyResult = this.safetyGate.check({
      artifactValid: integrityResult.valid,
      modelApproved: resolution.resolved,
      versionsCompatible: versionResult.compatible,
      snapshotValid: snapshotResult.valid,
      featuresValid: featureSchemaResult.valid,
      preprocessingValid: preprocessResult.success,
      predictionValid: outputResult.valid,
      provenanceComplete: provenanceValidation.valid,
    });

    if (!safetyResult.safe) {
      return this.buildFailure(
        inferenceId, input, 'SAFETY_GATE_FAILED',
        `Safety gate failed: ${safetyResult.failedChecks.join('; ')}`,
        'SAFETY_GATE',
        false, warnings,
        { modelResolutionMs, artifactLoadMs, featurePreparationMs, preprocessingMs, predictionMs, validationMs },
        startMs, nowMs, deps, onEvent,
      );
    }

    // =========================================================================
    // 006H-U — Persist Result
    // =========================================================================

    const totalMs = Date.now() - startMs;
    const latency: InferenceLatency = Object.freeze({
      modelResolutionMs,
      artifactLoadMs,
      featurePreparationMs,
      preprocessingMs,
      predictionMs,
      validationMs,
      totalInferenceMs: totalMs,
    });

    const result: InferenceResult = Object.freeze({
      success: true,
      status: 'SUCCESS',
      inferenceId,
      requestId: input.requestId,
      prediction,
      evidence: evidenceBuildResult.evidence,
      quality,
      provenance,
      warnings: Object.freeze(warnings),
      errors: Object.freeze([]),
      latency,
      timestamp: new Date(nowMs).toISOString(),
    });

    // Persist to registry if provided
    if (deps.registry) {
      const inferenceKey = buildInferenceKey(
        input.observationId,
        input.modelVersion,
        input.artifactVersion,
        INFERENCE_CONTRACT_VERSION,
      );
      deps.registry.persist(
        inferenceKey,
        result,
        input.modelVersion,
        input.artifactVersion,
        nowMs,
      );
    }

    emit('INFERENCE_COMPLETED', {
      inferenceId,
      status: 'SUCCESS',
      direction: evidenceBuildResult.evidence.direction,
      quality: quality.level,
      totalInferenceMs: totalMs,
    });

    return result;
  }

  // ===========================================================================
  // Private helpers
  // ===========================================================================

  private buildFailure(
    inferenceId: string,
    input: InferenceOrchestratorInput,
    code: InferenceFailureReason,
    message: string,
    stage: string,
    recoverable: boolean,
    warnings: readonly InferenceWarning[],
    latencyPartial: Omit<InferenceLatency, 'totalInferenceMs'>,
    startMs: number,
    nowMs: number,
    deps: InferenceOrchestratorDependencies,
    onEvent?: InferenceEventCallback,
  ): InferenceResult {
    const totalMs = Date.now() - startMs;
    const latency: InferenceLatency = Object.freeze({
      ...latencyPartial,
      totalInferenceMs: totalMs,
    });

    const error: InferenceError = Object.freeze({
      code,
      message,
      stage,
      recoverable,
      modelId: input.modelVersion,
      observationId: input.observationId,
      timestamp: new Date(nowMs).toISOString(),
    });

    onEvent?.('INFERENCE_FAILED', {
      inferenceId,
      code,
      stage,
      message,
    });

    const status = code === 'INFERENCE_UNAVAILABLE'
      ? 'UNAVAILABLE'
      : 'FAILED';

    return Object.freeze({
      success: false,
      status,
      inferenceId,
      requestId: input.requestId,
      prediction: null,
      evidence: null,
      quality: null,
      provenance: null,
      warnings: Object.freeze([...warnings]),
      errors: Object.freeze([error]),
      latency,
      timestamp: new Date(nowMs).toISOString(),
    });
  }

  private generateId(): string {
    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
}
