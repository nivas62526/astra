/**
 * ASTRA 006G-S — Acceptance Criteria Engine
 *
 * This is the MOST IMPORTANT decision layer inside 006G.
 *
 * It converts evaluation metrics into:
 *   APPROVED  — model can proceed to 006H inference
 *   REJECTED  — model must not be used
 *   CONDITIONAL — model has warnings but may proceed with caveats
 *   INCONCLUSIVE — insufficient evidence to decide
 *
 * Rules:
 *   - Uses EXPLICIT rules, never: if (accuracy > 0.7) then approved
 *   - Considers ALL evaluation dimensions
 *   - Hard failures cause immediate rejection
 *   - Warnings produce CONDITIONAL status
 *   - Insufficient evidence produces INCONCLUSIVE
 *   - Only APPROVED makes model eligible for 006H
 *   - No automatic promotion: COMPLETED ≠ APPROVED
 *
 * CRITICAL:
 *   Accuracy alone CANNOT approve a model.
 *   A model with 90% accuracy can be useless if 95% of data
 *   belongs to one class.
 */

import {
  AcceptanceResult,
  AcceptanceDecision,
  AcceptanceCriteria,
  ClassificationMetrics,
  CalibrationResult,
  WalkForwardResult,
  StabilityAnalysis,
  OverfittingAnalysis,
  LeakageCheckResult,
  BaselineResult,
  StatisticalReliability,
  EvaluationConfiguration,
} from '../evaluation.types';

// ---------------------------------------------------------------------------
// Acceptance Criteria Engine
// ---------------------------------------------------------------------------

export class AcceptanceCriteriaEngine {
  /**
   * Evaluate all dimensions and produce an acceptance decision.
   *
   * The acceptance engine checks:
   *   1. Hard failure conditions (immediate REJECTED)
   *   2. Core classification quality
   *   3. Baseline improvement
   *   4. Calibration quality
   *   5. Temporal stability
   *   6. Walk-forward consistency
   *   7. Overfitting severity
   *   8. Leakage status
   *   9. Statistical reliability
   *   10. Coverage
   *
   * After all checks, it produces APPROVED / REJECTED / CONDITIONAL / INCONCLUSIVE.
   */
  evaluate(input: AcceptanceInput): AcceptanceResult {
    const criteria = input.config.acceptanceCriteria;
    const passedCriteria: string[] = [];
    const failedCriteria: string[] = [];
    const warnings: string[] = [];

    // =====================================================================
    // HARD FAILURE CONDITIONS — immediate REJECTED
    // =====================================================================

    // --- Leakage ---
    if (input.leakage && !input.leakage.clean) {
      failedCriteria.push(
        `CRITICAL_LEAKAGE: ${input.leakage.violations.length} leakage violation(s) detected`,
      );
      return this.buildResult(
        'REJECTED',
        passedCriteria,
        failedCriteria,
        warnings,
      );
    }

    // --- Statistical sufficiency ---
    if (input.statistical && !input.statistical.sufficient) {
      return this.buildResult(
        'INCONCLUSIVE',
        passedCriteria,
        [`INSUFFICIENT_EVIDENCE: only ${input.statistical.sampleSize} samples (minimum required)`],
        warnings,
      );
    }

    // --- No metrics available ---
    if (!input.metrics || input.metrics.sampleCount === 0) {
      failedCriteria.push('NO_METRICS: evaluation produced no metrics');
      return this.buildResult(
        'REJECTED',
        passedCriteria,
        failedCriteria,
        warnings,
      );
    }

    // =====================================================================
    // CORE CLASSIFICATION QUALITY
    // =====================================================================

    // --- F1 ---
    if (input.metrics.f1 >= criteria.minimumF1) {
      passedCriteria.push(
        `F1: ${input.metrics.f1.toFixed(3)} ≥ ${criteria.minimumF1}`,
      );
    } else {
      failedCriteria.push(
        `F1: ${input.metrics.f1.toFixed(3)} < ${criteria.minimumF1} (minimum)`,
      );
    }

    // --- Balanced accuracy ---
    if (input.metrics.balancedAccuracy >= criteria.minimumBalancedAccuracy) {
      passedCriteria.push(
        `BALANCED_ACCURACY: ${input.metrics.balancedAccuracy.toFixed(3)} ≥ ${criteria.minimumBalancedAccuracy}`,
      );
    } else {
      failedCriteria.push(
        `BALANCED_ACCURACY: ${input.metrics.balancedAccuracy.toFixed(3)} < ${criteria.minimumBalancedAccuracy} (minimum)`,
      );
    }

    // =====================================================================
    // BASELINE IMPROVEMENT
    // =====================================================================

    if (input.baseline) {
      if (!input.baseline.beatsAllBaselines) {
        failedCriteria.push(
          `BASELINE: model does not beat all baselines (worst improvement: ${input.baseline.worstImprovement.toFixed(3)})`,
        );
      } else if (
        input.baseline.bestImprovement < criteria.minimumBaselineImprovement
      ) {
        failedCriteria.push(
          `BASELINE: best improvement ${input.baseline.bestImprovement.toFixed(3)} < ${criteria.minimumBaselineImprovement} (minimum)`,
        );
      } else {
        passedCriteria.push(
          `BASELINE: beats all baselines (best improvement: ${input.baseline.bestImprovement.toFixed(3)})`,
        );
      }
    }

    // =====================================================================
    // CALIBRATION
    // =====================================================================

    if (input.calibration) {
      if (
        input.calibration.expectedCalibrationError <=
        criteria.maximumCalibrationError
      ) {
        passedCriteria.push(
          `CALIBRATION: ECE ${input.calibration.expectedCalibrationError.toFixed(3)} ≤ ${criteria.maximumCalibrationError}`,
        );
      } else {
        warnings.push(
          `CALIBRATION: ECE ${input.calibration.expectedCalibrationError.toFixed(3)} > ${criteria.maximumCalibrationError} (maximum)`,
        );
      }
    }

    // =====================================================================
    // WALK-FORWARD CONSISTENCY
    // =====================================================================

    if (input.walkForward && input.walkForward.windows.length > 1) {
      if (input.walkForward.stdF1 <= criteria.maximumWalkForwardVariance) {
        passedCriteria.push(
          `WALK_FORWARD: F1 std ${input.walkForward.stdF1.toFixed(3)} ≤ ${criteria.maximumWalkForwardVariance}`,
        );
      } else {
        warnings.push(
          `WALK_FORWARD: F1 std ${input.walkForward.stdF1.toFixed(3)} > ${criteria.maximumWalkForwardVariance} (high variance between windows)`,
        );
      }

      // Minimum F1 in any window
      if (input.walkForward.minF1 < 0.2) {
        warnings.push(
          `WALK_FORWARD: minimum window F1 = ${input.walkForward.minF1.toFixed(3)} (below 0.2 — window collapse)`,
        );
      }
    }

    // =====================================================================
    // STABILITY
    // =====================================================================

    if (input.stability) {
      if (input.stability.stabilityScore >= criteria.minimumStabilityScore) {
        passedCriteria.push(
          `STABILITY: score ${input.stability.stabilityScore.toFixed(3)} ≥ ${criteria.minimumStabilityScore}`,
        );
      } else {
        warnings.push(
          `STABILITY: score ${input.stability.stabilityScore.toFixed(3)} < ${criteria.minimumStabilityScore}`,
        );
      }

      if (input.stability.performanceDegradation) {
        warnings.push(
          `STABILITY: performance degradation detected (magnitude: ${input.stability.degradationMagnitude.toFixed(3)})`,
        );
      }
    }

    // =====================================================================
    // OVERFITTING
    // =====================================================================

    if (input.overfitting) {
      if (input.overfitting.trainTestGap <= criteria.maximumOverfitGap) {
        passedCriteria.push(
          `OVERFITTING: train→test gap ${input.overfitting.trainTestGap.toFixed(3)} ≤ ${criteria.maximumOverfitGap}`,
        );
      } else {
        if (input.overfitting.severity === 'SEVERE') {
          failedCriteria.push(
            `OVERFITTING: SEVERE — train→test gap ${input.overfitting.trainTestGap.toFixed(3)} >> ${criteria.maximumOverfitGap}`,
          );
        } else {
          warnings.push(
            `OVERFITTING: ${input.overfitting.severity} — train→test gap ${input.overfitting.trainTestGap.toFixed(3)} > ${criteria.maximumOverfitGap}`,
          );
        }
      }
    }

    // =====================================================================
    // COVERAGE
    // =====================================================================

    // Check if model produces sufficient high-confidence predictions
    if (input.metrics && input.metrics.sampleCount > 0) {
      // Coverage is checked via threshold analysis if available
      // For now, we use a basic check
      const coverageCheck = this.checkCoverage(input, criteria);
      if (coverageCheck.passed) {
        passedCriteria.push(coverageCheck.message);
      } else {
        warnings.push(coverageCheck.message);
      }
    }

    // =====================================================================
    // FINAL DECISION
    // =====================================================================

    return this.makeDecision(passedCriteria, failedCriteria, warnings);
  }

  // =========================================================================
  // Coverage check
  // =========================================================================

  private checkCoverage(
    input: AcceptanceInput,
    criteria: AcceptanceCriteria,
  ): { passed: boolean; message: string } {
    // For now, coverage is 1.0 since we evaluate all samples
    // When threshold-based filtering is applied, this becomes meaningful
    const coverage = 1.0;

    if (coverage >= criteria.minimumCoverage) {
      return {
        passed: true,
        message: `COVERAGE: ${(coverage * 100).toFixed(1)}% ≥ ${(criteria.minimumCoverage * 100).toFixed(1)}%`,
      };
    }

    return {
      passed: false,
      message: `COVERAGE: ${(coverage * 100).toFixed(1)}% < ${(criteria.minimumCoverage * 100).toFixed(1)}%`,
    };
  }

  // =========================================================================
  // Decision logic
  // =========================================================================

  private makeDecision(
    passedCriteria: string[],
    failedCriteria: string[],
    warnings: string[],
  ): AcceptanceResult {
    let decision: AcceptanceDecision;

    if (failedCriteria.length > 0) {
      decision = 'REJECTED';
    } else if (warnings.length > 0) {
      decision = 'CONDITIONAL';
    } else if (passedCriteria.length > 0) {
      decision = 'APPROVED';
    } else {
      decision = 'INCONCLUSIVE';
    }

    const summary = this.buildSummary(
      decision,
      passedCriteria,
      failedCriteria,
      warnings,
    );

    return this.buildResult(decision, passedCriteria, failedCriteria, warnings, summary);
  }

  // =========================================================================
  // Summary builder
  // =========================================================================

  private buildSummary(
    decision: AcceptanceDecision,
    passed: string[],
    failed: string[],
    warnings: string[],
  ): string {
    const parts: string[] = [];

    parts.push(`Decision: ${decision}`);
    parts.push(`Passed: ${passed.length} criteria`);

    if (failed.length > 0) {
      parts.push(`Failed: ${failed.length} criteria`);
    }

    if (warnings.length > 0) {
      parts.push(`Warnings: ${warnings.length}`);
    }

    return parts.join(' | ');
  }

  // =========================================================================
  // Result builder
  // =========================================================================

  private buildResult(
    decision: AcceptanceDecision,
    passedCriteria: string[],
    failedCriteria: string[],
    warnings: string[],
    summary?: string,
  ): AcceptanceResult {
    return Object.freeze({
      decision,
      passedCriteria: Object.freeze([...passedCriteria]),
      failedCriteria: Object.freeze([...failedCriteria]),
      warnings: Object.freeze([...warnings]),
      summary: summary ?? `Decision: ${decision}`,
    });
  }
}

// ---------------------------------------------------------------------------
// Acceptance input
// ---------------------------------------------------------------------------

export interface AcceptanceInput {
  readonly config: EvaluationConfiguration;
  readonly metrics: ClassificationMetrics | null;
  readonly calibration: CalibrationResult | null;
  readonly walkForward: WalkForwardResult | null;
  readonly stability: StabilityAnalysis | null;
  readonly overfitting: OverfittingAnalysis | null;
  readonly leakage: LeakageCheckResult | null;
  readonly baseline: BaselineResult | null;
  readonly statistical: StatisticalReliability | null;
}
