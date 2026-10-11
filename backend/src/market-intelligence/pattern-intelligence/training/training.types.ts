/**
 * ASTRA 006F — TRAINING / FIT PIPELINE
 *
 * Training Contract
 *
 * This is the immutable contract that defines all types for
 * the ASTRA training pipeline. 006F sits beside frozen 006E
 * as the learnable/training layer.
 *
 * 006F does NOT:
 *   - Replace or modify 006E
 *   - Make live BUY/SELL decisions
 *   - Perform final model evaluation (that's 006G)
 *   - Use future information during training
 */

import { PatternMemoryCompatibility } from '../memory/pattern-memory.types';

// ---------------------------------------------------------------------------
// Contract versions
// ---------------------------------------------------------------------------

export const TRAINING_CONTRACT_VERSION = '006F-1.0';
export const TRAINING_SCHEMA_VERSION = '006F-SCHEMA-1';
export const TRAINING_ARTIFACT_VERSION = '006F-ARTIFACT-1';
export const TRAINING_CONFIG_VERSION = '006F-CONFIG-1';

// ---------------------------------------------------------------------------
// Training run status
// ---------------------------------------------------------------------------

export const TRAINING_RUN_STATUSES = [
  'PENDING',
  'VALIDATING',
  'SPLITTING',
  'PREPARING',
  'FITTING',
  'DIAGNOSTICS',
  'BUILDING_ARTIFACT',
  'VERIFYING',
  'COMPLETED',
  'FAILED',
] as const;

export type TrainingRunStatus =
  (typeof TRAINING_RUN_STATUSES)[number];

// ---------------------------------------------------------------------------
// Training failure reasons
// ---------------------------------------------------------------------------

export const TRAINING_FAILURE_REASONS = [
  'DATASET_INVALID',
  'VERSION_INCOMPATIBLE',
  'FEATURE_SCHEMA_INVALID',
  'LABEL_SCHEMA_INVALID',
  'INSUFFICIENT_DATA',
  'INSUFFICIENT_CLASSES',
  'LEAKAGE_DETECTED',
  'SPLIT_INVALID',
  'TRAINING_CONFIGURATION_INVALID',
  'MODEL_FIT_FAILED',
  'MODEL_SERIALIZATION_FAILED',
  'ARTIFACT_INTEGRITY_FAILED',
] as const;

export type TrainingFailureReason =
  (typeof TRAINING_FAILURE_REASONS)[number];

// ---------------------------------------------------------------------------
// Model family / algorithm
// ---------------------------------------------------------------------------

export const MODEL_FAMILIES = [
  'LINEAR',
  'TREE',
  'ENSEMBLE',
  'CUSTOM',
] as const;

export type ModelFamily = (typeof MODEL_FAMILIES)[number];

export const MODEL_ALGORITHMS = [
  'LOGISTIC_REGRESSION',
  'DECISION_TREE',
  'GRADIENT_BOOSTING',
  'RANDOM_FOREST',
  'CUSTOM',
] as const;

export type ModelAlgorithm = (typeof MODEL_ALGORITHMS)[number];

// ---------------------------------------------------------------------------
// Model registry status
// ---------------------------------------------------------------------------

export const MODEL_REGISTRY_STATUSES = [
  'TRAINING',
  'COMPLETED',
  'VALIDATION_PENDING',
  'APPROVED',
  'REJECTED',
  'RETIRED',
  'FAILED',
] as const;

export type ModelRegistryStatus =
  (typeof MODEL_REGISTRY_STATUSES)[number];

// ---------------------------------------------------------------------------
// Missing value policy
// ---------------------------------------------------------------------------

export const MISSING_VALUE_POLICIES = [
  'REJECT',
  'IMPUTE_ZERO',
  'IMPUTE_MEAN',
  'IMPUTE_MEDIAN',
  'MASK',
] as const;

export type MissingValuePolicy =
  (typeof MISSING_VALUE_POLICIES)[number];

// ---------------------------------------------------------------------------
// Class weight strategy
// ---------------------------------------------------------------------------

export const CLASS_WEIGHT_STRATEGIES = [
  'NONE',
  'BALANCED',
  'CUSTOM',
] as const;

export type ClassWeightStrategy =
  (typeof CLASS_WEIGHT_STRATEGIES)[number];

// ---------------------------------------------------------------------------
// Training configuration
// ---------------------------------------------------------------------------

export interface TrainingConfiguration {
  readonly configVersion: typeof TRAINING_CONFIG_VERSION;
  readonly modelFamily: ModelFamily;
  readonly algorithm: ModelAlgorithm;
  readonly seed: number;
  readonly hyperparameters: Readonly<Record<string, number | string | boolean>>;

  readonly missingValuePolicy: MissingValuePolicy;
  readonly classWeightStrategy: ClassWeightStrategy;
  readonly customClassWeights?: Readonly<Record<string, number>>;

  readonly normalizationEnabled: boolean;

  readonly purgeWindowBars: number;
  readonly embargoWindowBars: number;

  readonly minimumSamples: number;
  readonly minimumClassSamples: number;
  readonly minimumFeatureCoverage: number;

  readonly maxIterations?: number;
  readonly convergenceThreshold?: number;
  readonly regularizationStrength?: number;
}

// ---------------------------------------------------------------------------
// Label definition
// ---------------------------------------------------------------------------

export interface TrainingLabelDefinition {
  readonly labelVersion: string;
  readonly labelName: string;
  readonly labelType: 'CATEGORICAL' | 'CONTINUOUS';
  readonly classes: readonly string[];
  readonly classEncoding: Readonly<Record<string, number>>;
  readonly lookaheadWindowBars: number;
}

// ---------------------------------------------------------------------------
// Dataset information — recorded in the training run
// ---------------------------------------------------------------------------

export interface TrainingDatasetInfo {
  readonly totalRecords: number;
  readonly usableRecords: number;
  readonly rejectedRecords: number;
  readonly trainingRecords: number;
  readonly validationRecords: number;
  readonly reservedTestRecords: number;
  readonly classDistribution: Readonly<Record<string, number>>;
  readonly regimeDistribution: Readonly<Record<string, number>>;
}

// ---------------------------------------------------------------------------
// Training diagnostics — what happened during fitting
// ---------------------------------------------------------------------------

export interface TrainingDiagnostics {
  readonly iterations: number;
  readonly converged: boolean;
  readonly finalObjective: number | null;
  readonly trainingDurationMs: number;
  readonly featureCount: number;
  readonly sampleCount: number;
  readonly classDistribution: Readonly<Record<string, number>>;
  readonly missingFeatureDistribution: Readonly<Record<string, number>>;
  readonly rejectedRecordCount: number;
  readonly warnings: readonly string[];
}

// ---------------------------------------------------------------------------
// Training provenance
// ---------------------------------------------------------------------------

export interface TrainingProvenance {
  readonly sourceDataset: string;
  readonly sourceDatasetHash: string;
  readonly sourceSnapshotVersion: string;
  readonly sourceFeatureVocabulary: string;
  readonly trainingCodeVersion: string;
  readonly configurationHash: string;
  readonly artifactHash: string;
  readonly compatibility: PatternMemoryCompatibility;
}

// ---------------------------------------------------------------------------
// Model artifact metadata
// ---------------------------------------------------------------------------

export interface ModelArtifactMetadata {
  readonly modelVersion: string;
  readonly artifactVersion: typeof TRAINING_ARTIFACT_VERSION;
  readonly modelFamily: ModelFamily;
  readonly algorithm: ModelAlgorithm;
  readonly featureCount: number;
  readonly featureNames: readonly string[];
  readonly labelDefinition: TrainingLabelDefinition;
  readonly configuration: TrainingConfiguration;
  readonly provenance: TrainingProvenance;
  readonly diagnostics: TrainingDiagnostics;
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------
// Model artifact — the complete serialized trained model
// ---------------------------------------------------------------------------

export interface ModelArtifact {
  readonly metadata: ModelArtifactMetadata;

  /**
   * Serialized model weights / parameters.
   * The exact shape depends on the ModelProvider.
   * Stored as a JSON-serializable object.
   */
  readonly model: Readonly<Record<string, unknown>>;

  /**
   * Serialized preprocessing state (e.g. scaler parameters).
   * Fitted ONLY on training data.
   */
  readonly preprocessing: Readonly<Record<string, unknown>>;

  readonly integrityHash: string;
}

// ---------------------------------------------------------------------------
// Model registry entry
// ---------------------------------------------------------------------------

export interface ModelRegistryEntry {
  readonly modelVersion: string;
  readonly status: ModelRegistryStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly trainingRunId: string;
  readonly datasetVersion: string;
  readonly featureVersion: string;
  readonly artifactHash: string;
}

// ---------------------------------------------------------------------------
// Training run — the top-level record
// ---------------------------------------------------------------------------

export interface TrainingRun {
  readonly trainingRunId: string;
  readonly contractVersion: typeof TRAINING_CONTRACT_VERSION;
  readonly schemaVersion: typeof TRAINING_SCHEMA_VERSION;

  readonly datasetVersion: string;
  readonly modelType: string;
  readonly modelVersion: string;
  readonly configurationVersion: typeof TRAINING_CONFIG_VERSION;
  readonly featureVectorVersion: string;
  readonly featureVocabularyVersion: string;

  readonly startedAt: string;
  readonly completedAt: string | null;

  readonly status: TrainingRunStatus;
  readonly failureReason: TrainingFailureReason | null;
  readonly failureDetail: string | null;

  readonly seed: number;

  readonly datasetInfo: TrainingDatasetInfo;
  readonly configuration: TrainingConfiguration;
  readonly labelDefinition: TrainingLabelDefinition;
  readonly diagnostics: TrainingDiagnostics | null;
  readonly provenance: TrainingProvenance | null;
}

// ---------------------------------------------------------------------------
// Compatibility gate result
// ---------------------------------------------------------------------------

export interface CompatibilityGateResult {
  readonly compatible: boolean;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Dataset integrity result
// ---------------------------------------------------------------------------

export interface DatasetIntegrityResult {
  readonly valid: boolean;
  readonly totalRecords: number;
  readonly validRecords: number;
  readonly invalidRecords: number;
  readonly duplicateRecords: number;
  readonly issues: readonly DatasetIntegrityIssue[];
}

export interface DatasetIntegrityIssue {
  readonly observationId: string;
  readonly code: string;
  readonly message: string;
}

// ---------------------------------------------------------------------------
// Temporal split result
// ---------------------------------------------------------------------------

export interface TemporalSplitResult {
  readonly trainIndices: readonly number[];
  readonly validationIndices: readonly number[];
  readonly testIndices: readonly number[];
  readonly purgedCount: number;
  readonly embargoedCount: number;
  readonly trainRange: { from: string; to: string };
  readonly validationRange: { from: string; to: string };
  readonly testRange: { from: string; to: string };
}

// ---------------------------------------------------------------------------
// Feature preparation result
// ---------------------------------------------------------------------------

export interface FeaturePreparationResult {
  readonly featureMatrix: readonly (readonly number[])[];
  readonly featureNames: readonly string[];
  readonly labels: readonly number[];
  readonly sampleCount: number;
  readonly featureCount: number;
  readonly imputedCount: number;
  readonly rejectedCount: number;
  readonly scalerState: Readonly<Record<string, unknown>> | null;
}

// ---------------------------------------------------------------------------
// Leakage detection result
// ---------------------------------------------------------------------------

export interface LeakageDetectionResult {
  readonly clean: boolean;
  readonly violations: readonly LeakageViolation[];
}

export interface LeakageViolation {
  readonly type:
    | 'TEMPORAL_OVERLAP'
    | 'DUPLICATE_ACROSS_SPLITS'
    | 'FUTURE_FEATURE'
    | 'NORMALIZATION_LEAK'
    | 'LABEL_WINDOW_OVERLAP';
  readonly detail: string;
}

// ---------------------------------------------------------------------------
// Training pipeline result — the final output of 006F
// ---------------------------------------------------------------------------

export interface TrainingPipelineResult {
  readonly success: boolean;
  readonly trainingRun: TrainingRun;
  readonly artifact: ModelArtifact | null;
  readonly registryEntry: ModelRegistryEntry | null;
  readonly integrityValid: boolean;
  readonly integrityViolations: readonly string[];
}
