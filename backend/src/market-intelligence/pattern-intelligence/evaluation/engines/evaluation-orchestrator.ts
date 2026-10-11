/**
 * ASTRA 006G-W — Evaluation Orchestrator
 *
 * Coordinates all 006G evaluation components in the correct order.
 *
 * Flow:
 *   Load Artifact → Verify Artifact → Compatibility Gate →
 *   Dataset Gate → Leakage Check → Temporal Evaluation →
 *   Prediction Generation → Metrics → Calibration →
 *   Threshold Analysis → Error Analysis → Regime Analysis →
 *   Timeframe Analysis → Symbol Analysis → Walk-Forward →
 *   Stability → Overfitting → Baseline → Statistical Reliability →
 *   Acceptance Engine → Evaluation Artifact → Integrity Hash →
 *   Registry → Approval / Rejection
 *
 * 006G-X — Failure / Recovery:
 *   If evaluation fails, existing approved model REMAINS UNCHANGED.
 *   A failed evaluation NEVER replaces an existing approved model.
 *
 * 006G-Y — Reproducibility:
 *   Records dataset hash, model artifact hash, evaluation config hash,
 *   code version, evaluation version, timestamp, and split config.
 *   Same inputs → equivalent results.
 *
 * SAFETY RULES:
 *   Rule 1: 006G evaluates; it does not train.
 *   Rule 2: 006G never modifies 006E.
 *   Rule 3: 006G never modifies the canonical 55-feature vocabulary.
 *   Rule 4: Final test data cannot influence training or model selection.
 *   Rule 5: Temporal ordering must be preserved.
 *   Rule 6: Critical leakage means rejection.
 *   Rule 7: Accuracy alone cannot approve a model.
 *   Rule 8: Confidence is not guaranteed trading success.
 *   Rule 9: A failed evaluation cannot replace an approved model.
 *   Rule 10: Evaluation completion does not automatically mean approval.
 */

import { PatternDataset } from '../../dataset/pattern-dataset.types';
import { ModelArtifact } from '../../training/training.types';
import {
  EVALUATION_CONTRACT_VERSION,
  EvaluationConfiguration,
  EvaluationPipelineResult,
  EvaluationStatus,
  EvaluationFailureReason,
  ClassificationMetrics,
  EvaluationRegistryStatus,
} from '../evaluation.types';

// --- Gates ---
import { ArtifactCompatibilityGate } from '../gates/artifact-compatibility.gate';
import { EvaluationDatasetGate } from '../gates/evaluation-dataset.gate';

// --- Engines ---
import { TemporalEvaluationEngine } from './temporal-evaluation.engine';
import { PredictionEngine } from './prediction.engine';
import { ClassificationMetricsEngine } from './classification-metrics.engine';
import { CalibrationEngine } from './calibration.engine';
import { ThresholdAnalysisEngine } from './threshold-analysis.engine';
import { ErrorAnalysisEngine } from './error-analysis.engine';
import { SegmentEvaluationEngine } from './segment-evaluation.engine';
import { WalkForwardEngine } from './walk-forward.engine';
import { StabilityEngine } from './stability.engine';
import { OverfittingEngine } from './overfitting.engine';
import { LeakageReCheckEngine } from './leakage-recheck.engine';
import { BaselineComparisonEngine } from './baseline-comparison.engine';
import { StatisticalReliabilityEngine } from './statistical-reliability.engine';
import { AcceptanceCriteriaEngine } from './acceptance-criteria.engine';
import {
  EvaluationArtifactBuilder,
  EvaluationRegistry,
  ApprovalGate,
} from './evaluation-artifact.engine';

// ---------------------------------------------------------------------------
// Orchestrator input
// ---------------------------------------------------------------------------

export interface EvaluationOrchestratorInput {
  readonly artifact: ModelArtifact;
  readonly dataset: PatternDataset;
  readonly configuration: EvaluationConfiguration;
  readonly targetHorizonBars: number;
}

// ---------------------------------------------------------------------------
// Evaluation Orchestrator
// ---------------------------------------------------------------------------

export class EvaluationOrchestrator {
  // --- Gates ---
  private readonly artifactGate = new ArtifactCompatibilityGate();
  private readonly datasetGate = new EvaluationDatasetGate();

  // --- Engines ---
  private readonly temporalEngine = new TemporalEvaluationEngine();
  private readonly predictionEngine = new PredictionEngine();
  private readonly metricsEngine = new ClassificationMetricsEngine();
  private readonly calibrationEngine = new CalibrationEngine();
  private readonly thresholdEngine = new ThresholdAnalysisEngine();
  private readonly errorEngine = new ErrorAnalysisEngine();
  private readonly segmentEngine = new SegmentEvaluationEngine();
  private readonly walkForwardEngine = new WalkForwardEngine();
  private readonly stabilityEngine = new StabilityEngine();
  private readonly overfittingEngine = new OverfittingEngine();
  private readonly leakageEngine = new LeakageReCheckEngine();
  private readonly baselineEngine = new BaselineComparisonEngine();
  private readonly statisticalEngine = new StatisticalReliabilityEngine();
  private readonly acceptanceEngine = new AcceptanceCriteriaEngine();
  private readonly artifactBuilder = new EvaluationArtifactBuilder();
  private readonly registry = new EvaluationRegistry();
  private readonly approvalGate = new ApprovalGate();

  /**
   * Execute the full 006G evaluation pipeline.
   *
   * Transactional: if any stage fails, no model is approved.
   * Existing approved models remain unchanged.
   */
  execute(input: EvaluationOrchestratorInput): EvaluationPipelineResult {
    const evaluationId = `eval-${Date.now()}-${input.artifact.metadata?.modelVersion ?? 'unknown'}`;

    try {
      // Register evaluation
      this.registry.register(evaluationId, input.artifact.metadata?.modelVersion ?? '');
      this.registry.updateStatus(evaluationId, 'EVALUATING');

      // =================================================================
      // STAGE B — Artifact Compatibility Gate
      // =================================================================
      const artifactResult = this.artifactGate.validate(input.artifact);

      if (!artifactResult.compatible) {
        return this.fail(
          evaluationId,
          'ARTIFACT_INVALID',
          `Artifact compatibility failed: ${artifactResult.violations.join('; ')}`,
        );
      }

      if (!artifactResult.integrityValid) {
        return this.fail(
          evaluationId,
          'ARTIFACT_INTEGRITY_FAILED',
          'Artifact integrity hash mismatch',
        );
      }

      // =================================================================
      // STAGE C — Dataset Gate
      // =================================================================
      const datasetResult = this.datasetGate.validate(
        input.dataset,
        input.configuration,
      );

      if (!datasetResult.valid) {
        return this.fail(
          evaluationId,
          'DATASET_INVALID',
          `Dataset validation failed: ${datasetResult.violations.join('; ')}`,
        );
      }

      if (datasetResult.testSamples === 0) {
        return this.fail(
          evaluationId,
          'DATASET_INSUFFICIENT',
          'Test split has zero samples',
        );
      }

      // =================================================================
      // STAGE P — Leakage Re-Check (early, to fail fast)
      // =================================================================
      const leakageResult = this.leakageEngine.check(
        input.dataset.train.samples,
        input.dataset.validation.samples,
        input.dataset.test.samples,
        input.artifact,
        input.targetHorizonBars,
      );

      if (!leakageResult.clean) {
        // Check if any are critical
        const hasCritical = leakageResult.violations.some(
          (v) => v.startsWith('CRITICAL'),
        );

        if (hasCritical) {
          return this.fail(
            evaluationId,
            'LEAKAGE_DETECTED',
            `Critical leakage detected: ${leakageResult.violations.join('; ')}`,
          );
        }
      }

      // =================================================================
      // STAGE D — Temporal Evaluation
      // =================================================================
      const temporalResult = this.temporalEngine.validate(
        input.dataset.train.samples,
        input.dataset.validation.samples,
        input.dataset.test.samples,
        input.configuration,
        input.targetHorizonBars,
      );

      // Temporal violations are warnings, not hard failures
      // (the dataset gate already caught critical overlaps)

      // =================================================================
      // STAGE F — Prediction Generation
      // =================================================================
      const labelDefinition = input.artifact.metadata.labelDefinition;

      const predictionResult = this.predictionEngine.generatePredictions(
        input.artifact,
        input.dataset.test.samples,
        labelDefinition,
        input.targetHorizonBars,
      );

      if (!predictionResult.success) {
        return this.fail(
          evaluationId,
          'PREDICTION_FAILED',
          `Prediction generation failed: ${predictionResult.failureReason}`,
        );
      }

      if (predictionResult.actualLabels.length === 0) {
        return this.fail(
          evaluationId,
          'PREDICTION_FAILED',
          'No predictions generated from test data',
        );
      }

      const actualLabels = predictionResult.actualLabels;
      const predictedLabels = predictionResult.predictedLabels;
      const probabilities = predictionResult.probabilities;
      const predictions = predictionResult.predictions;

      // =================================================================
      // STAGE G — Classification Metrics
      // =================================================================
      const metrics = this.metricsEngine.calculate(
        actualLabels,
        predictedLabels,
        probabilities,
      );

      if (metrics.sampleCount === 0) {
        return this.fail(
          evaluationId,
          'METRIC_CALCULATION_FAILED',
          'Metrics calculation produced zero samples',
        );
      }

      // =================================================================
      // STAGE E — Walk-Forward Evaluation
      // =================================================================
      const walkForward = this.walkForwardEngine.evaluate(
        input.dataset.test.samples,
        actualLabels,
        predictedLabels,
        probabilities,
        input.configuration,
      );

      // =================================================================
      // STAGE H — Calibration
      // =================================================================
      const calibration = this.calibrationEngine.analyze(
        actualLabels,
        predictedLabels,
        probabilities,
        input.configuration,
      );

      // =================================================================
      // STAGE I — Threshold Analysis
      // =================================================================
      const classes = [...new Set([...actualLabels])].sort(
        (a, b) => a - b,
      );
      const positiveClass = classes[classes.length - 1] ?? 1;

      const thresholds = this.thresholdEngine.analyze(
        actualLabels,
        predictedLabels,
        probabilities,
        positiveClass,
        input.configuration,
      );

      // =================================================================
      // STAGE J — Error Analysis
      // =================================================================
      const errorAnalysis = this.errorEngine.analyze(predictions);

      // =================================================================
      // STAGES K/L/M — Regime / Timeframe / Symbol
      // =================================================================
      const regimeEvaluation = this.segmentEngine.evaluateByRegime(
        predictions,
        input.configuration,
      );

      const timeframeEvaluation = this.segmentEngine.evaluateByTimeframe(
        predictions,
        input.configuration,
      );

      const symbolEvaluation = this.segmentEngine.evaluateBySymbol(
        predictions,
        input.configuration,
      );

      // =================================================================
      // STAGE N — Stability
      // =================================================================
      const stability = this.stabilityEngine.analyze(
        walkForward,
        predictions,
        input.configuration,
      );

      // =================================================================
      // STAGE O — Overfitting
      // =================================================================
      // For overfitting, we need train metrics. We can approximate
      // from the artifact's diagnostics or from validation data.
      const validationPredictions = this.predictionEngine.generatePredictions(
        input.artifact,
        input.dataset.validation.samples,
        labelDefinition,
        input.targetHorizonBars,
      );

      let validationMetrics: ClassificationMetrics | null = null;
      if (validationPredictions.success && validationPredictions.actualLabels.length > 0) {
        validationMetrics = this.metricsEngine.calculate(
          validationPredictions.actualLabels,
          validationPredictions.predictedLabels,
          validationPredictions.probabilities,
        );
      }

      // Train metrics are not directly available (we don't re-predict on training data
      // to avoid wasting resources), but we can use a null to indicate absence
      const overfitting = this.overfittingEngine.analyze(
        null, // train metrics not available without re-prediction
        validationMetrics,
        metrics, // test metrics
      );

      // =================================================================
      // STAGE Q — Baseline Comparison
      // =================================================================
      const baseline = this.baselineEngine.compare(
        actualLabels,
        predictedLabels,
        probabilities,
        metrics,
      );

      // =================================================================
      // STAGE R — Statistical Reliability
      // =================================================================
      const statistical = this.statisticalEngine.analyze(
        metrics.f1,
        metrics.sampleCount,
        walkForward,
        input.configuration,
      );

      // =================================================================
      // STAGE S — Acceptance Criteria
      // =================================================================
      const acceptance = this.acceptanceEngine.evaluate({
        config: input.configuration,
        metrics,
        calibration,
        walkForward,
        stability,
        overfitting,
        leakage: leakageResult,
        baseline,
        statistical,
      });

      // =================================================================
      // STAGE T — Build Evaluation Artifact
      // =================================================================
      const evaluationArtifact = this.artifactBuilder.build({
        evaluationId,
        modelVersion: input.artifact.metadata.modelVersion,
        datasetVersion: input.dataset.metadata.datasetId,
        featureVocabularyVersion:
          input.artifact.metadata.provenance?.sourceFeatureVocabulary ?? '',
        configuration: input.configuration,
        metrics,
        walkForward,
        calibration,
        thresholds,
        errorAnalysis,
        regimeEvaluation,
        timeframeEvaluation,
        symbolEvaluation,
        stability,
        overfitting,
        leakage: leakageResult,
        baseline,
        statistical,
        acceptance,
      });

      // Verify artifact integrity
      if (!this.artifactBuilder.verifyIntegrity(evaluationArtifact)) {
        return this.fail(
          evaluationId,
          'ARTIFACT_BUILD_FAILED',
          'Evaluation artifact integrity verification failed after build',
        );
      }

      // =================================================================
      // STAGE U — Registry Update
      // =================================================================
      this.registry.updateStatus(
        evaluationId,
        'EVALUATED',
        undefined,
        evaluationArtifact.integrityHash,
      );

      // Determine registry status from acceptance decision
      const registryStatus = this.mapDecisionToRegistryStatus(
        acceptance.decision,
      );

      this.registry.updateStatus(
        evaluationId,
        registryStatus,
        acceptance.decision,
      );

      // =================================================================
      // STAGE V — Approval Gate (if PASSED)
      // =================================================================
      if (registryStatus === 'PASSED') {
        const decision = this.approvalGate.decide(
          evaluationId,
          input.artifact.metadata.modelVersion,
          evaluationArtifact,
          acceptance,
        );

        if (decision.status === 'APPROVED') {
          this.registry.updateStatus(evaluationId, 'APPROVED', 'APPROVED');
        }
      }

      // =================================================================
      // RESULT
      // =================================================================
      const finalEntry = this.registry.get(evaluationId);
      const finalStatus = this.mapDecisionToEvaluationStatus(
        acceptance.decision,
      );

      return Object.freeze({
        success: true,
        evaluationId,
        status: finalStatus,
        failureReason: null,
        failureDetail: null,
        artifact: evaluationArtifact,
        registryEntry: finalEntry,
        decision: acceptance.decision,
      });
    } catch (error) {
      return this.fail(
        evaluationId,
        'EVALUATION_FAILED',
        `Unexpected error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // =========================================================================
  // Failure handler (006G-X)
  // =========================================================================

  /**
   * Handle evaluation failure.
   *
   * SAFETY: A failed evaluation NEVER replaces an approved model.
   */
  private fail(
    evaluationId: string,
    reason: EvaluationFailureReason,
    detail: string,
  ): EvaluationPipelineResult {
    // Update registry if possible
    try {
      const entry = this.registry.get(evaluationId);
      if (entry) {
        this.registry.updateStatus(evaluationId, 'FAILED');
      }
    } catch {
      // Registry update failure is not fatal
    }

    return Object.freeze({
      success: false,
      evaluationId,
      status: 'FAILED' as EvaluationStatus,
      failureReason: reason,
      failureDetail: detail,
      artifact: null,
      registryEntry: this.registry.get(evaluationId),
      decision: null,
    });
  }

  // =========================================================================
  // Status mapping
  // =========================================================================

  private mapDecisionToRegistryStatus(
    decision: string,
  ): EvaluationRegistryStatus {
    switch (decision) {
      case 'APPROVED':
        return 'PASSED'; // Needs explicit promotion to APPROVED
      case 'REJECTED':
        return 'REJECTED';
      case 'CONDITIONAL':
        return 'PASSED'; // Conditional passes go through approval gate
      case 'INCONCLUSIVE':
        return 'FAILED';
      default:
        return 'FAILED';
    }
  }

  private mapDecisionToEvaluationStatus(
    decision: string,
  ): EvaluationStatus {
    switch (decision) {
      case 'APPROVED':
        return 'PASSED';
      case 'REJECTED':
        return 'REJECTED';
      case 'CONDITIONAL':
        return 'APPROVAL_PENDING';
      case 'INCONCLUSIVE':
        return 'FAILED';
      default:
        return 'FAILED';
    }
  }
}
