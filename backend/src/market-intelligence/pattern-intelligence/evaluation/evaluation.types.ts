/**
 * ASTRA 006G — MODEL EVALUATION & VALIDATION
 *
 * Evaluation Contract
 *
 * 006G evaluates trained models from 006F. It does NOT:
 *   - Train the model (that's 006F)
 *   - Modify 006E (Decision Intelligence)
 *   - Tune the model using the test set
 *   - Make BUY/SELL decisions
 *   - Treat confidence as profit probability
 *   - Automatically promote models
 */

import { PatternMemoryCompatibility } from '../memory/pattern-memory.types';

// ---------------------------------------------------------------------------
// Contract versions
// ---------------------------------------------------------------------------

export const EVALUATION_CONTRACT_VERSION = '006G-1.0';
export const EVALUATION_SCHEMA_VERSION = '006G-SCHEMA-1';
export const EVALUATION_ARTIFACT_VERSION = '006G-ARTIFACT-1';
export const EVALUATION_CONFIG_VERSION = '006G-CONFIG-1';

// ---------------------------------------------------------------------------
// Evaluation status
// ---------------------------------------------------------------------------

export const EVALUATION_STATUSES = [
  'NOT_STARTED',
  'RUNNING',
  'COMPLETED',
  'PASSED',
  'FAILED',
  'REJECTED',
  'APPROVAL_PENDING',
] as const;

export type EvaluationStatus =
  (typeof EVALUATION_STATUSES)[number];

// ---------------------------------------------------------------------------
// Evaluation failure reasons
// ---------------------------------------------------------------------------

export const EVALUATION_FAILURE_REASONS = [
  'ARTIFACT_INVALID',
  'ARTIFACT_INTEGRITY_FAILED',
  'VERSION_INCOMPATIBLE',
  'DATASET_INVALID',
  'DATASET_INSUFFICIENT',
  'FEATURE_SCHEMA_INVALID',
  'LABEL_SCHEMA_INVALID',
  'SPLIT_INVALID',
  'LEAKAGE_DETECTED',
  'PREDICTION_FAILED',
  'METRIC_CALCULATION_FAILED',
  'CALIBRATION_FAILED',
  'BASELINE_FAILED',
  'EVALUATION_FAILED',
  'ARTIFACT_BUILD_FAILED',
  'EVALUATION_ARTIFACT_INTEGRITY_FAILED',
  'REGISTRY_FAILED',
] as const;

export type EvaluationFailureReason =
  (typeof EVALUATION_FAILURE_REASONS)[number];

// ---------------------------------------------------------------------------
// Acceptance decision
// ---------------------------------------------------------------------------

export const ACCEPTANCE_DECISIONS = [
  'APPROVED',
  'REJECTED',
  'CONDITIONAL',
  'INCONCLUSIVE',
] as const;

export type AcceptanceDecision =
  (typeof ACCEPTANCE_DECISIONS)[number];

// ---------------------------------------------------------------------------
// Evaluation registry status
// ---------------------------------------------------------------------------

export const EVALUATION_REGISTRY_STATUSES = [
  'EVALUATION_PENDING',
  'EVALUATING',
  'EVALUATED',
  'PASSED',
  'FAILED',
  'APPROVED',
  'REJECTED',
  'SUPERSEDED',
] as const;

export type EvaluationRegistryStatus =
  (typeof EVALUATION_REGISTRY_STATUSES)[number];

// ---------------------------------------------------------------------------
// Evaluation configuration
// ---------------------------------------------------------------------------

export interface EvaluationConfiguration {
  readonly configVersion: typeof EVALUATION_CONFIG_VERSION;
  readonly walkForwardWindows: number;
  readonly minimumSamplesPerWindow: number;
  readonly minimumSamplesPerRegime: number;
  readonly minimumSamplesPerTimeframe: number;
  readonly minimumSamplesPerSymbol: number;
  readonly calibrationBins: number;
  readonly thresholds: readonly number[];
  readonly purgeWindowBars: number;
  readonly embargoWindowBars: number;

  readonly acceptanceCriteria: AcceptanceCriteria;
}

export interface AcceptanceCriteria {
  readonly minimumF1: number;
  readonly minimumBalancedAccuracy: number;
  readonly maximumCalibrationError: number;
  readonly maximumOverfitGap: number;
  readonly minimumBaselineImprovement: number;
  readonly maximumWalkForwardVariance: number;
  readonly minimumCoverage: number;
  readonly minimumStabilityScore: number;
}

// ---------------------------------------------------------------------------
// Prediction record
// ---------------------------------------------------------------------------

export interface PredictionRecord {
  readonly observationId: string;
  readonly timestamp: string;
  readonly actualLabel: number;
  readonly predictedLabel: number;
  readonly modelScore: number;
  readonly probabilities: readonly number[];
  readonly symbol: string;
  readonly timeframe: string;
  readonly regime: string;
  readonly evaluationWindow: number;
}

// ---------------------------------------------------------------------------
// Classification metrics
// ---------------------------------------------------------------------------

export interface ClassificationMetrics {
  readonly accuracy: number;
  readonly balancedAccuracy: number;
  readonly precision: number;
  readonly recall: number;
  readonly f1: number;
  readonly macroPrecision: number;
  readonly macroRecall: number;
  readonly macroF1: number;
  readonly logLoss: number;
  readonly brierScore: number;
  readonly sampleCount: number;
  readonly classDistribution: Readonly<Record<string, number>>;
  readonly perClassMetrics: Readonly<
    Record<
      string,
      {
        precision: number;
        recall: number;
        f1: number;
        support: number;
      }
    >
  >;
}

// ---------------------------------------------------------------------------
// Confusion matrix
// ---------------------------------------------------------------------------

export interface ConfusionMatrix {
  readonly classes: readonly number[];
  readonly matrix: readonly (readonly number[])[];
  readonly truePositives: Readonly<Record<string, number>>;
  readonly falsePositives: Readonly<Record<string, number>>;
  readonly trueNegatives: Readonly<Record<string, number>>;
  readonly falseNegatives: Readonly<Record<string, number>>;
}

// ---------------------------------------------------------------------------
// Calibration
// ---------------------------------------------------------------------------

export interface CalibrationBin {
  readonly binStart: number;
  readonly binEnd: number;
  readonly meanPredictedConfidence: number;
  readonly observedFrequency: number;
  readonly sampleCount: number;
  readonly gap: number;
}

export interface CalibrationResult {
  readonly bins: readonly CalibrationBin[];
  readonly expectedCalibrationError: number;
  readonly maximumCalibrationError: number;
  readonly brierScore: number;
  readonly sampleCount: number;
}

// ---------------------------------------------------------------------------
// Threshold analysis
// ---------------------------------------------------------------------------

export interface ThresholdPoint {
  readonly threshold: number;
  readonly precision: number;
  readonly recall: number;
  readonly f1: number;
  readonly coverage: number;
  readonly falsePositiveRate: number;
  readonly falseNegativeRate: number;
  readonly sampleCount: number;
}

export interface ThresholdResult {
  readonly points: readonly ThresholdPoint[];
  readonly optimalThreshold: number;
  readonly optimalF1: number;
}

// ---------------------------------------------------------------------------
// Error analysis
// ---------------------------------------------------------------------------

export interface ErrorRecord {
  readonly observationId: string;
  readonly timestamp: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly regime: string;
  readonly actualClass: number;
  readonly predictedClass: number;
  readonly modelScore: number;
  readonly evaluationWindow: number;
}

export interface ErrorAnalysis {
  readonly confusionMatrix: ConfusionMatrix;
  readonly totalErrors: number;
  readonly errorRate: number;
  readonly topErrors: readonly ErrorRecord[];
  readonly errorsByClass: Readonly<Record<string, number>>;
  readonly errorsByRegime: Readonly<Record<string, number>>;
}

// ---------------------------------------------------------------------------
// Walk-forward
// ---------------------------------------------------------------------------

export interface WalkForwardWindow {
  readonly windowId: number;
  readonly trainPeriod: { from: string; to: string };
  readonly testPeriod: { from: string; to: string };
  readonly sampleCount: number;
  readonly metrics: ClassificationMetrics;
}

export interface WalkForwardResult {
  readonly windows: readonly WalkForwardWindow[];
  readonly meanF1: number;
  readonly medianF1: number;
  readonly minF1: number;
  readonly maxF1: number;
  readonly stdF1: number;
  readonly performanceDrift: number;
  readonly windowConsistency: number;
}

// ---------------------------------------------------------------------------
// Regime / Timeframe / Symbol evaluation
// ---------------------------------------------------------------------------

export interface SegmentEvaluation {
  readonly segmentName: string;
  readonly sampleCount: number;
  readonly metrics: ClassificationMetrics;
  readonly calibration: CalibrationResult | null;
  readonly coverage: number;
  readonly sufficient: boolean;
}

export interface RegimeEvaluation {
  readonly segments: readonly SegmentEvaluation[];
  readonly regimeStability: number;
}

export interface TimeframeEvaluation {
  readonly segments: readonly SegmentEvaluation[];
}

export interface SymbolEvaluation {
  readonly segments: readonly SegmentEvaluation[];
}

// ---------------------------------------------------------------------------
// Stability
// ---------------------------------------------------------------------------

export interface StabilityAnalysis {
  readonly rollingF1: readonly number[];
  readonly rollingAccuracy: readonly number[];
  readonly performanceDegradation: boolean;
  readonly degradationMagnitude: number;
  readonly stabilityScore: number;
}

// ---------------------------------------------------------------------------
// Overfitting
// ---------------------------------------------------------------------------

export interface OverfittingAnalysis {
  readonly trainMetric: number;
  readonly validationMetric: number;
  readonly testMetric: number;
  readonly trainValGap: number;
  readonly valTestGap: number;
  readonly trainTestGap: number;
  readonly overfittingDetected: boolean;
  readonly severity: 'NONE' | 'MILD' | 'MODERATE' | 'SEVERE';
}

// ---------------------------------------------------------------------------
// Leakage
// ---------------------------------------------------------------------------

export interface LeakageCheckResult {
  readonly clean: boolean;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Baseline
// ---------------------------------------------------------------------------

export interface BaselineComparison {
  readonly baselineName: string;
  readonly baselineMetric: number;
  readonly modelMetric: number;
  readonly improvement: number;
  readonly modelBetter: boolean;
}

export interface BaselineResult {
  readonly comparisons: readonly BaselineComparison[];
  readonly beatsAllBaselines: boolean;
  readonly bestImprovement: number;
  readonly worstImprovement: number;
}

// ---------------------------------------------------------------------------
// Statistical reliability
// ---------------------------------------------------------------------------

export interface StatisticalReliability {
  readonly sampleSize: number;
  readonly sufficient: boolean;
  readonly f1ConfidenceInterval: { low: number; high: number };
  readonly metricVariance: number;
  readonly windowVariance: number;
}

// ---------------------------------------------------------------------------
// Acceptance result
// ---------------------------------------------------------------------------

export interface AcceptanceResult {
  readonly decision: AcceptanceDecision;
  readonly passedCriteria: readonly string[];
  readonly failedCriteria: readonly string[];
  readonly warnings: readonly string[];
  readonly summary: string;
}

// ---------------------------------------------------------------------------
// Evaluation artifact
// ---------------------------------------------------------------------------

export interface EvaluationArtifactMetadata {
  readonly evaluationId: string;
  readonly evaluationVersion: typeof EVALUATION_CONTRACT_VERSION;
  readonly artifactVersion: typeof EVALUATION_ARTIFACT_VERSION;
  readonly modelVersion: string;
  readonly datasetVersion: string;
  readonly featureVocabularyVersion: string;
  readonly configuration: EvaluationConfiguration;
  readonly createdAt: string;
}

export interface EvaluationArtifact {
  readonly metadata: EvaluationArtifactMetadata;
  readonly metrics: ClassificationMetrics;
  readonly walkForward: WalkForwardResult;
  readonly calibration: CalibrationResult;
  readonly thresholds: ThresholdResult;
  readonly errorAnalysis: ErrorAnalysis;
  readonly regimeEvaluation: RegimeEvaluation;
  readonly timeframeEvaluation: TimeframeEvaluation;
  readonly symbolEvaluation: SymbolEvaluation;
  readonly stability: StabilityAnalysis;
  readonly overfitting: OverfittingAnalysis;
  readonly leakage: LeakageCheckResult;
  readonly baseline: BaselineResult;
  readonly statistical: StatisticalReliability;
  readonly acceptance: AcceptanceResult;
  readonly integrityHash: string;
}

// ---------------------------------------------------------------------------
// Registry entry
// ---------------------------------------------------------------------------

export interface EvaluationRegistryEntry {
  readonly evaluationId: string;
  readonly modelVersion: string;
  readonly status: EvaluationRegistryStatus;
  readonly decision: AcceptanceDecision | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly artifactHash: string;
}

// ---------------------------------------------------------------------------
// Evaluation pipeline result
// ---------------------------------------------------------------------------

export interface EvaluationPipelineResult {
  readonly success: boolean;
  readonly evaluationId: string;
  readonly status: EvaluationStatus;
  readonly failureReason: EvaluationFailureReason | null;
  readonly failureDetail: string | null;
  readonly artifact: EvaluationArtifact | null;
  readonly registryEntry: EvaluationRegistryEntry | null;
  readonly decision: AcceptanceDecision | null;
}
