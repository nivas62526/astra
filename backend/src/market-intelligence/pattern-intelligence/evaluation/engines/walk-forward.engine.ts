/**
 * ASTRA 006G-E — Walk-Forward Evaluation Engine
 *
 * Implements walk-forward (anchored expanding window) evaluation.
 *
 * Walk-forward evaluation is MANDATORY for ASTRA because:
 *   - Market data is non-stationary
 *   - A model must prove it works repeatedly, not just in one period
 *   - Collapse in a single window reveals instability
 *
 * Each window:
 *   1. Defines a train period and a test period
 *   2. Generates predictions on the test period using the artifact
 *   3. Calculates independent metrics per window
 *
 * The engine then aggregates across all windows to produce:
 *   - Mean, median, min, max, std of F1
 *   - Performance drift (trend of F1 across windows)
 *   - Window consistency (how stable performance is)
 *
 * CRITICAL: Walk-forward does NOT retrain the model.
 * It uses the SAME frozen artifact across all windows.
 * The "windows" represent different evaluation periods,
 * not retraining cycles.
 *
 * In future iterations, full walk-forward retraining can be layered
 * on top, but 006G-E evaluates a single frozen artifact.
 */

import { PatternDatasetSample } from '../../dataset/pattern-dataset.types';
import {
  ClassificationMetrics,
  WalkForwardWindow,
  WalkForwardResult,
  EvaluationConfiguration,
} from '../evaluation.types';
import { ClassificationMetricsEngine } from './classification-metrics.engine';

// ---------------------------------------------------------------------------
// Walk-Forward Evaluation Engine
// ---------------------------------------------------------------------------

export class WalkForwardEngine {
  private readonly metricsEngine = new ClassificationMetricsEngine();

  /**
   * Execute walk-forward evaluation on evaluation data.
   *
   * Divides the evaluation samples into sequential windows.
   * For each window, calculates independent classification metrics.
   * Then aggregates across windows.
   *
   * @param evaluationSamples - Chronologically sorted test/evaluation samples
   * @param actualLabels - Actual labels aligned with evaluationSamples
   * @param predictedLabels - Model predictions aligned with evaluationSamples
   * @param probabilities - Model probability outputs aligned with evaluationSamples
   * @param config - Evaluation configuration
   */
  evaluate(
    evaluationSamples: readonly PatternDatasetSample[],
    actualLabels: readonly number[],
    predictedLabels: readonly number[],
    probabilities: readonly (readonly number[])[],
    config: EvaluationConfiguration,
  ): WalkForwardResult {
    const windowCount = config.walkForwardWindows;

    if (evaluationSamples.length === 0 || windowCount < 1) {
      return this.emptyResult();
    }

    // --- Sort samples chronologically ---
    const indices = Array.from(
      { length: evaluationSamples.length },
      (_, i) => i,
    );

    indices.sort(
      (a, b) =>
        new Date(evaluationSamples[a].observedAt).getTime() -
        new Date(evaluationSamples[b].observedAt).getTime(),
    );

    // --- Divide into sequential windows ---
    const windows: WalkForwardWindow[] = [];
    const samplesPerWindow = Math.floor(indices.length / windowCount);
    const remainder = indices.length % windowCount;

    let offset = 0;

    for (let w = 0; w < windowCount; w++) {
      // Distribute remainder across first windows
      const windowSize = samplesPerWindow + (w < remainder ? 1 : 0);

      if (windowSize === 0) continue;

      const windowIndices = indices.slice(offset, offset + windowSize);
      offset += windowSize;

      if (windowIndices.length < 2) continue;

      // Extract labels and predictions for this window
      const windowActual = windowIndices.map((i) => actualLabels[i]);
      const windowPredicted = windowIndices.map((i) => predictedLabels[i]);
      const windowProbs = windowIndices.map((i) => probabilities[i]);

      // Calculate metrics for this window
      const metrics = this.metricsEngine.calculate(
        windowActual,
        windowPredicted,
        windowProbs,
      );

      const firstSample = evaluationSamples[windowIndices[0]];
      const lastSample = evaluationSamples[windowIndices[windowIndices.length - 1]];

      windows.push(
        Object.freeze({
          windowId: w + 1,
          trainPeriod: {
            from: '', // Not applicable — we evaluate a frozen artifact
            to: '',
          },
          testPeriod: {
            from: firstSample.observedAt,
            to: lastSample.observedAt,
          },
          sampleCount: windowIndices.length,
          metrics,
        }),
      );
    }

    if (windows.length === 0) {
      return this.emptyResult();
    }

    // --- Aggregate across windows ---
    return this.aggregate(windows);
  }

  // =========================================================================
  // Aggregation
  // =========================================================================

  private aggregate(windows: readonly WalkForwardWindow[]): WalkForwardResult {
    const f1Values = windows.map((w) => w.metrics.f1);

    const meanF1 = this.mean(f1Values);
    const medianF1 = this.median(f1Values);
    const minF1 = Math.min(...f1Values);
    const maxF1 = Math.max(...f1Values);
    const stdF1 = this.standardDeviation(f1Values);

    // Performance drift: slope of F1 across windows
    const performanceDrift = this.calculateDrift(f1Values);

    // Window consistency: 1 - (std / mean) — higher is better
    const windowConsistency =
      meanF1 > 0 ? Math.max(0, 1 - stdF1 / meanF1) : 0;

    return Object.freeze({
      windows: Object.freeze(windows),
      meanF1,
      medianF1,
      minF1,
      maxF1,
      stdF1,
      performanceDrift,
      windowConsistency,
    });
  }

  // =========================================================================
  // Statistical helpers
  // =========================================================================

  private mean(values: readonly number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((s, v) => s + v, 0) / values.length;
  }

  private median(values: readonly number[]): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }

  private standardDeviation(values: readonly number[]): number {
    if (values.length < 2) return 0;
    const avg = this.mean(values);
    const sumSquares = values.reduce(
      (s, v) => s + (v - avg) ** 2,
      0,
    );
    return Math.sqrt(sumSquares / (values.length - 1));
  }

  /**
   * Calculate performance drift as the slope of a simple linear regression
   * of F1 values across window indices.
   *
   * Negative drift = degrading performance over time.
   */
  private calculateDrift(values: readonly number[]): number {
    if (values.length < 2) return 0;

    const n = values.length;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;

    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += values[i];
      sumXY += i * values[i];
      sumXX += i * i;
    }

    const denom = n * sumXX - sumX * sumX;
    if (denom === 0) return 0;

    return (n * sumXY - sumX * sumY) / denom;
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(): WalkForwardResult {
    return Object.freeze({
      windows: Object.freeze([]),
      meanF1: 0,
      medianF1: 0,
      minF1: 0,
      maxF1: 0,
      stdF1: 0,
      performanceDrift: 0,
      windowConsistency: 0,
    });
  }
}
