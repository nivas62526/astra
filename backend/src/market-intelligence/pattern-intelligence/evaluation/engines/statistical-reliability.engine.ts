/**
 * ASTRA 006G-R — Statistical Reliability Engine
 *
 * Evaluates statistical reliability of evaluation results.
 *
 * Analyzes:
 *   - Sample size sufficiency
 *   - F1 confidence intervals (bootstrap)
 *   - Metric variance across walk-forward windows
 *   - Window-to-window variance
 *
 * The purpose is NOT to manufacture statistical significance.
 * The purpose is to determine:
 *   "Is the observed improvement large enough and stable enough
 *    to be meaningful?"
 *
 * Small-sample protection:
 *   If sampleCount < minimum, the evaluator must NOT produce
 *   a misleading PASS. State = INSUFFICIENT_EVIDENCE.
 */

import {
  StatisticalReliability,
  WalkForwardResult,
  EvaluationConfiguration,
} from '../evaluation.types';

// ---------------------------------------------------------------------------
// Minimum sample thresholds
// ---------------------------------------------------------------------------

const ABSOLUTE_MINIMUM_SAMPLES = 30;

// ---------------------------------------------------------------------------
// Statistical Reliability Engine
// ---------------------------------------------------------------------------

export class StatisticalReliabilityEngine {
  /**
   * Evaluate statistical reliability of model metrics.
   *
   * @param f1 - The model's overall F1 score
   * @param sampleCount - Total evaluation sample count
   * @param walkForward - Walk-forward results for window variance
   * @param config - Evaluation configuration
   */
  analyze(
    f1: number,
    sampleCount: number,
    walkForward: WalkForwardResult,
    config: EvaluationConfiguration,
  ): StatisticalReliability {
    // --- Sample sufficiency ---
    const sufficient =
      sampleCount >= ABSOLUTE_MINIMUM_SAMPLES &&
      sampleCount >= config.minimumSamplesPerWindow;

    // --- F1 confidence interval (Wilson score approximation) ---
    const f1CI = this.wilsonConfidenceInterval(f1, sampleCount);

    // --- Metric variance from walk-forward ---
    const windowF1Values = walkForward.windows.map((w) => w.metrics.f1);
    const metricVariance = this.variance(windowF1Values);
    const windowVariance = this.coefficientOfVariation(windowF1Values);

    return Object.freeze({
      sampleSize: sampleCount,
      sufficient,
      f1ConfidenceInterval: Object.freeze(f1CI),
      metricVariance,
      windowVariance,
    });
  }

  // =========================================================================
  // Confidence interval
  // =========================================================================

  /**
   * Wilson score confidence interval for a proportion.
   *
   * This is more accurate than the normal approximation for small samples.
   * Uses 95% confidence (z = 1.96).
   */
  private wilsonConfidenceInterval(
    proportion: number,
    n: number,
  ): { low: number; high: number } {
    if (n === 0) {
      return { low: 0, high: 0 };
    }

    const z = 1.96; // 95% confidence
    const p = Math.max(0, Math.min(1, proportion));
    const denominator = 1 + (z * z) / n;

    const center = p + (z * z) / (2 * n);
    const margin = z * Math.sqrt(
      (p * (1 - p) + (z * z) / (4 * n)) / n,
    );

    const low = Math.max(0, (center - margin) / denominator);
    const high = Math.min(1, (center + margin) / denominator);

    return { low, high };
  }

  // =========================================================================
  // Statistical helpers
  // =========================================================================

  private variance(values: readonly number[]): number {
    if (values.length < 2) return 0;

    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sumSq = values.reduce((s, v) => s + (v - mean) ** 2, 0);

    return sumSq / (values.length - 1);
  }

  private coefficientOfVariation(values: readonly number[]): number {
    if (values.length < 2) return 0;

    const mean = values.reduce((s, v) => s + v, 0) / values.length;

    if (mean === 0) return Infinity;

    const std = Math.sqrt(this.variance(values));
    return std / Math.abs(mean);
  }
}
