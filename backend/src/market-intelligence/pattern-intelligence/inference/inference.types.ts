/**
 * ASTRA 006H — INFERENCE ENGINE
 *
 * Inference Contract
 *
 * 006H applies an APPROVED 006F model artifact to a new, validated
 * ASTRA Pattern Snapshot and produces structured Model Evidence
 * for 006E Decision Intelligence.
 *
 * 006H must NOT:
 *   - Train models
 *   - Fine-tune models
 *   - Evaluate model quality
 *   - Change model weights
 *   - Modify the approved artifact
 *   - Calculate final ASTRA confidence
 *   - Calculate final risk
 *   - Produce BUY/SELL decisions
 *   - Bypass 006E
 *   - Modify Pattern Feature Registry
 *   - Reorder the canonical 55 features
 *   - Interpret model confidence as profit probability
 *
 * A model prediction is EVIDENCE, never AUTHORITY.
 */

import { PatternMemoryCompatibility } from '../memory/pattern-memory.types';
import {
  EvidenceCategory,
  EvidenceDirection,
} from '../decision/decision-model.types';

// ---------------------------------------------------------------------------
// Contract versions
// ---------------------------------------------------------------------------

export const INFERENCE_CONTRACT_VERSION = '006H-1.0';
export const INFERENCE_SCHEMA_VERSION = '006H-SCHEMA-1';
export const INFERENCE_RESULT_VERSION = '006H-RESULT-1';

// ---------------------------------------------------------------------------
// Inference status
// ---------------------------------------------------------------------------

export const INFERENCE_STATUSES = [
  'SUCCESS',
  'FAILED',
  'UNAVAILABLE',
  'REJECTED',
  'DEGRADED',
] as const;

export type InferenceStatus = (typeof INFERENCE_STATUSES)[number];

// ---------------------------------------------------------------------------
// Inference failure reasons
// ---------------------------------------------------------------------------

export const INFERENCE_FAILURE_REASONS = [
  'MODEL_NOT_FOUND',
  'MODEL_NOT_APPROVED',
  'MODEL_RETIRED',
  'ARTIFACT_CORRUPTED',
  'VERSION_INCOMPATIBLE',
  'SNAPSHOT_INVALID',
  'SNAPSHOT_STALE',
  'FUTURE_DATA_DETECTED',
  'FEATURE_SCHEMA_INVALID',
  'FEATURE_VALUE_INVALID',
  'MISSING_FEATURE_UNSUPPORTED',
  'PREPROCESSING_INVALID',
  'MODEL_LOAD_FAILED',
  'MODEL_PREDICTION_FAILED',
  'MODEL_OUTPUT_INVALID',
  'PROVENANCE_INVALID',
  'EVIDENCE_BUILD_FAILED',
  'SAFETY_GATE_FAILED',
  'INFERENCE_UNAVAILABLE',
] as const;

export type InferenceFailureReason =
  (typeof INFERENCE_FAILURE_REASONS)[number];

// ---------------------------------------------------------------------------
// Snapshot freshness
// ---------------------------------------------------------------------------

export const SNAPSHOT_FRESHNESS_STATES = [
  'FRESH',
  'STALE_WARNING',
  'STALE_REJECTED',
] as const;

export type SnapshotFreshness =
  (typeof SNAPSHOT_FRESHNESS_STATES)[number];

// ---------------------------------------------------------------------------
// Inference quality levels
// ---------------------------------------------------------------------------

export const INFERENCE_QUALITY_LEVELS = [
  'FULL',
  'DEGRADED',
  'UNRELIABLE',
  'REJECTED',
] as const;

export type InferenceQualityLevel =
  (typeof INFERENCE_QUALITY_LEVELS)[number];

// ---------------------------------------------------------------------------
// Confidence semantics
// ---------------------------------------------------------------------------

export const CONFIDENCE_SEMANTICS = [
  'CALIBRATED_PROBABILITY',
  'UNCALIBRATED_SCORE',
  'UNKNOWN',
] as const;

export type ConfidenceSemantics =
  (typeof CONFIDENCE_SEMANTICS)[number];

// ---------------------------------------------------------------------------
// Inference request
// ---------------------------------------------------------------------------

export interface InferenceRequest {
  readonly requestId: string;
  readonly observationId: string;
  readonly snapshot: InferenceSnapshotRef;
  readonly requestedAt: string;
  readonly source: string;
  readonly modelReference: InferenceModelReference;
  readonly symbol?: string;
  readonly timeframe?: string;
  readonly traceId?: string;
}

export interface InferenceSnapshotRef {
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
}

export interface InferenceModelReference {
  readonly modelVersion: string;
  readonly artifactVersion: string;
}

// ---------------------------------------------------------------------------
// Inference input (validated)
// ---------------------------------------------------------------------------

export interface InferenceInput {
  readonly featureNames: readonly string[];
  readonly featureValues: readonly number[];
  readonly featureAvailability: readonly string[];
  readonly featureCount: number;
  readonly missingFeatureCount: number;
  readonly invalidFeatureCount: number;
  readonly imputedFeatureCount: number;
  readonly preprocessed: boolean;
}

// ---------------------------------------------------------------------------
// Inference prediction
// ---------------------------------------------------------------------------

export interface InferencePrediction {
  readonly predictedClass: number;
  readonly predictedLabel: string;
  readonly classScores: readonly number[];
  readonly classLabels: readonly string[];
  readonly modelScore: number;
  readonly modelProbability: number | null;
  readonly modelConfidence: number;
  readonly confidenceSemantics: ConfidenceSemantics;
}

// ---------------------------------------------------------------------------
// Inference evidence — what goes to 006E
// ---------------------------------------------------------------------------

export interface InferenceEvidence {
  readonly id: string;
  readonly source: string;
  readonly category: EvidenceCategory;
  readonly direction: EvidenceDirection;
  readonly strength: number;
  readonly confidence: number;
  readonly reliability: number;
  readonly dataQuality: number;
  readonly timestamp: string;
  readonly timeframe: string;
  readonly provenance: string;
}

// ---------------------------------------------------------------------------
// Inference quality
// ---------------------------------------------------------------------------

export interface InferenceQuality {
  readonly level: InferenceQualityLevel;
  readonly snapshotFreshness: SnapshotFreshness;
  readonly featureCoverage: number;
  readonly missingFeatureCount: number;
  readonly invalidFeatureCount: number;
  readonly imputedFeatureCount: number;
  readonly preprocessingIntact: boolean;
  readonly modelIntact: boolean;
  readonly versionCompatible: boolean;
}

// ---------------------------------------------------------------------------
// Inference provenance
// ---------------------------------------------------------------------------

export interface InferenceProvenance {
  readonly inferenceId: string;
  readonly observationId: string;
  readonly requestId: string;
  readonly modelVersion: string;
  readonly artifactVersion: string;
  readonly artifactHash: string;
  readonly evaluationVersion: string;
  readonly featureVectorVersion: string;
  readonly featureVocabularyVersion: string;
  readonly snapshotVersion: string;
  readonly preprocessingVersion: string;
  readonly inferenceContractVersion: typeof INFERENCE_CONTRACT_VERSION;
  readonly timestamp: string;
  readonly source: string;
  readonly featureCount: number;
  readonly missingCount: number;
  readonly invalidCount: number;
  readonly imputedCount: number;
  readonly preprocessingHash: string;
  readonly inputHash: string;
}

// ---------------------------------------------------------------------------
// Inference warning / error
// ---------------------------------------------------------------------------

export interface InferenceWarning {
  readonly code: string;
  readonly message: string;
  readonly stage: string;
}

export interface InferenceError {
  readonly code: InferenceFailureReason;
  readonly message: string;
  readonly stage: string;
  readonly recoverable: boolean;
  readonly modelId: string;
  readonly observationId: string;
  readonly timestamp: string;
}

// ---------------------------------------------------------------------------
// Inference result — the complete output of 006H
// ---------------------------------------------------------------------------

export interface InferenceResult {
  readonly success: boolean;
  readonly status: InferenceStatus;
  readonly inferenceId: string;
  readonly requestId: string;
  readonly prediction: InferencePrediction | null;
  readonly evidence: InferenceEvidence | null;
  readonly quality: InferenceQuality | null;
  readonly provenance: InferenceProvenance | null;
  readonly warnings: readonly InferenceWarning[];
  readonly errors: readonly InferenceError[];
  readonly latency: InferenceLatency;
  readonly timestamp: string;
}

// ---------------------------------------------------------------------------
// Inference latency
// ---------------------------------------------------------------------------

export interface InferenceLatency {
  readonly modelResolutionMs: number;
  readonly artifactLoadMs: number;
  readonly featurePreparationMs: number;
  readonly preprocessingMs: number;
  readonly predictionMs: number;
  readonly validationMs: number;
  readonly totalInferenceMs: number;
}

// ---------------------------------------------------------------------------
// Inference configuration
// ---------------------------------------------------------------------------

export interface InferenceConfiguration {
  readonly configVersion: typeof INFERENCE_RESULT_VERSION;
  readonly staleFreshnessMs: number;
  readonly rejectedFreshnessMs: number;
  readonly maxMissingFeaturesAllowed: number;
  readonly requireApprovedModel: boolean;
  readonly requireIntegrityVerification: boolean;
  readonly requireVersionCompatibility: boolean;
  readonly defaultConfidenceSemantics: ConfidenceSemantics;
  readonly safeFailureOnUnavailable: boolean;
}
