/**
 * ASTRA 006G-I — Threshold Analysis Engine
 *
 * Evaluates model behavior across different decision thresholds.
 *
 * For each threshold, calculates:
 *   - Precision, Recall, F1
 *   - Coverage (% of samples above threshold)
 *   - False positive rate, false negative rate
 *
 * CRITICAL RULE:
 *   Threshold selection MUST NOT use the final test set.
 *   Thresholds must be frozen before final test evaluation.
 *   This engine analyzes thresholds; it does NOT select them.
 *
 * Coverage analysis prevents ASTRA from appearing excellent
 * simply because it performs well on a tiny subset.
 */

import {
  ThresholdResult,
  ThresholdPoint,
  EvaluationConfiguration,
} from '../evaluation.types';

// ---------------------------------------------------------------------------
// Threshold Analysis Engine
// ---------------------------------------------------------------------------

export class ThresholdAnalysisEngine {
  /**
   * Evaluate model metrics at each configured threshold.
   *
   * @param actualLabels - Ground truth labels
   * @param predictedLabels - Model-predicted class labels
   * @param probabilities - Per-sample probability vectors
   * @param positiveClass - The class index to treat as "positive" for threshold analysis
   * @param config - Evaluation configuration (for threshold values)
   */
  analyze(
    actualLabels: readonly number[],
    predictedLabels: readonly number[],
    probabilities: readonly (readonly number[])[],
    positiveClass: number,
    config: EvaluationConfiguration,
  ): ThresholdResult {
    const n = actualLabels.length;

    if (n === 0 || probabilities.length !== n) {
      return this.emptyResult();
    }

    // --- Determine positive class index in probability vectors ---
    const allClasses = [...new Set([...actualLabels, ...predictedLabels])].sort(
      (a, b) => a - b,
    );
    const positiveIdx = allClasses.indexOf(positiveClass);

    if (positiveIdx < 0) {
      return this.emptyResult();
    }

    // --- Extract positive-class probabilities ---
    const positiveProbabilities = probabilities.map((probs) => {
      if (!probs || positiveIdx >= probs.length) return 0;
      return probs[positiveIdx];
    });

    // --- Evaluate at each threshold ---
    const points: ThresholdPoint[] = [];
    let bestF1 = -1;
    let bestThreshold = config.thresholds[0] ?? 0.5;

    for (const threshold of config.thresholds) {
      const point = this.evaluateAtThreshold(
        actualLabels,
        positiveProbabilities,
        positiveClass,
        threshold,
        n,
      );

      points.push(point);

      if (point.f1 > bestF1) {
        bestF1 = point.f1;
        bestThreshold = threshold;
      }
    }

    return Object.freeze({
      points: Object.freeze(points),
      optimalThreshold: bestThreshold,
      optimalF1: bestF1,
    });
  }

  // =========================================================================
  // Threshold evaluation
  // =========================================================================

  private evaluateAtThreshold(
    actualLabels: readonly number[],
    positiveProbabilities: readonly number[],
    positiveClass: number,
    threshold: number,
    totalSamples: number,
  ): ThresholdPoint {
    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;
    let aboveThreshold = 0;

    for (let i = 0; i < actualLabels.length; i++) {
      const isActualPositive = actualLabels[i] === positiveClass;
      const isPredictedPositive = positiveProbabilities[i] >= threshold;

      if (isPredictedPositive) aboveThreshold++;

      if (isPredictedPositive && isActualPositive) tp++;
      else if (isPredictedPositive && !isActualPositive) fp++;
      else if (!isPredictedPositive && isActualPositive) fn++;
      else tn++;
    }

    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 =
      precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : 0;

    const coverage = totalSamples > 0 ? aboveThreshold / totalSamples : 0;
    const falsePositiveRate = fp + tn > 0 ? fp / (fp + tn) : 0;
    const falseNegativeRate = fn + tp > 0 ? fn / (fn + tp) : 0;

    return Object.freeze({
      threshold,
      precision,
      recall,
      f1,
      coverage,
      falsePositiveRate,
      falseNegativeRate,
      sampleCount: aboveThreshold,
    });
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(): ThresholdResult {
    return Object.freeze({
      points: Object.freeze([]),
      optimalThreshold: 0.5,
      optimalF1: 0,
    });
  }
}
