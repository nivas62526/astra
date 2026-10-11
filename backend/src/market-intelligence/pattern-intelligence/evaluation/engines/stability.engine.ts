/**
 * ASTRA 006G-N — Stability Analysis Engine
 *
 * Evaluates whether model performance remains stable over time.
 *
 * Tracks:
 *   - Rolling F1 across evaluation windows
 *   - Rolling accuracy across evaluation windows
 *   - Performance degradation detection
 *   - Degradation magnitude
 *   - Overall stability score
 *
 * Performance Drift Detection:
 *   Compare earlier and later evaluation windows.
 *   Example:
 *     Early:  F1 = 0.78
 *     Middle: F1 = 0.75
 *     Recent: F1 = 0.59
 *   This triggers a degradation warning.
 *
 * The engine does NOT retrain or modify the model.
 */

import {
  StabilityAnalysis,
  WalkForwardResult,
  PredictionRecord,
  EvaluationConfiguration,
} from '../evaluation.types';
import { ClassificationMetricsEngine } from './classification-metrics.engine';

// ---------------------------------------------------------------------------
// Stability Analysis Engine
// ---------------------------------------------------------------------------

export class StabilityEngine {
  private readonly metricsEngine = new ClassificationMetricsEngine();

  /**
   * Analyze performance stability across time.
   *
   * Uses walk-forward window results to detect degradation.
   * Also computes rolling metrics from chronologically-ordered predictions.
   *
   * @param walkForward - Walk-forward evaluation results
   * @param predictions - All predictions, chronologically ordered
   * @param config - Evaluation configuration
   */
  analyze(
    walkForward: WalkForwardResult,
    predictions: readonly PredictionRecord[],
    config: EvaluationConfiguration,
  ): StabilityAnalysis {
    if (walkForward.windows.length === 0 && predictions.length === 0) {
      return this.emptyResult();
    }

    // --- Rolling F1 from walk-forward windows ---
    const rollingF1 = walkForward.windows.map((w) => w.metrics.f1);
    const rollingAccuracy = walkForward.windows.map(
      (w) => w.metrics.accuracy,
    );

    // --- If walk-forward has insufficient windows, compute from predictions ---
    if (rollingF1.length < 2 && predictions.length >= 20) {
      return this.analyzeFromPredictions(predictions, config);
    }

    // --- Performance degradation detection ---
    const { degraded, magnitude } = this.detectDegradation(rollingF1);

    // --- Stability score ---
    // Combines window consistency with absence of degradation
    const stabilityScore = this.computeStabilityScore(
      rollingF1,
      degraded,
      magnitude,
    );

    return Object.freeze({
      rollingF1: Object.freeze([...rollingF1]),
      rollingAccuracy: Object.freeze([...rollingAccuracy]),
      performanceDegradation: degraded,
      degradationMagnitude: magnitude,
      stabilityScore,
    });
  }

  // =========================================================================
  // Prediction-based rolling analysis (fallback)
  // =========================================================================

  private analyzeFromPredictions(
    predictions: readonly PredictionRecord[],
    config: EvaluationConfiguration,
  ): StabilityAnalysis {
    // Sort predictions chronologically
    const sorted = [...predictions].sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    // Divide into rolling windows
    const windowCount = Math.max(
      config.walkForwardWindows,
      3,
    );
    const windowSize = Math.floor(sorted.length / windowCount);

    if (windowSize < 5) {
      return this.emptyResult();
    }

    const rollingF1: number[] = [];
    const rollingAccuracy: number[] = [];

    for (let w = 0; w < windowCount; w++) {
      const start = w * windowSize;
      const end =
        w === windowCount - 1 ? sorted.length : start + windowSize;
      const windowPreds = sorted.slice(start, end);

      if (windowPreds.length < 2) continue;

      const actual = windowPreds.map((p) => p.actualLabel);
      const predicted = windowPreds.map((p) => p.predictedLabel);
      const probs = windowPreds.map((p) => p.probabilities);

      const metrics = this.metricsEngine.calculate(
        actual,
        predicted,
        probs,
      );

      rollingF1.push(metrics.f1);
      rollingAccuracy.push(metrics.accuracy);
    }

    const { degraded, magnitude } = this.detectDegradation(rollingF1);
    const stabilityScore = this.computeStabilityScore(
      rollingF1,
      degraded,
      magnitude,
    );

    return Object.freeze({
      rollingF1: Object.freeze(rollingF1),
      rollingAccuracy: Object.freeze(rollingAccuracy),
      performanceDegradation: degraded,
      degradationMagnitude: magnitude,
      stabilityScore,
    });
  }

  // =========================================================================
  // Degradation detection
  // =========================================================================

  /**
   * Detect performance degradation by comparing first half to second half.
   *
   * If the latter half's mean F1 is significantly lower than the
   * first half's, degradation is detected.
   */
  private detectDegradation(f1Values: readonly number[]): {
    degraded: boolean;
    magnitude: number;
  } {
    if (f1Values.length < 2) {
      return { degraded: false, magnitude: 0 };
    }

    const mid = Math.floor(f1Values.length / 2);
    const firstHalf = f1Values.slice(0, mid);
    const secondHalf = f1Values.slice(mid);

    const firstMean = this.mean(firstHalf);
    const secondMean = this.mean(secondHalf);

    const magnitude = firstMean - secondMean;

    // Degradation if second half is >10% worse than first half
    const degraded = magnitude > 0.10;

    return { degraded, magnitude: Math.max(0, magnitude) };
  }

  // =========================================================================
  // Stability score
  // =========================================================================

  /**
   * Compute a stability score from 0 to 1.
   *
   * Components:
   *   - Consistency: 1 - coefficient of variation (lower variation = higher score)
   *   - Non-degradation: penalty for detected degradation
   *   - Minimum performance: penalty if any window drops below 0.3 F1
   */
  private computeStabilityScore(
    f1Values: readonly number[],
    degraded: boolean,
    degradationMagnitude: number,
  ): number {
    if (f1Values.length === 0) return 0;

    const avg = this.mean(f1Values);
    const std = this.standardDeviation(f1Values);

    // Consistency component (coefficient of variation → stability)
    const cv = avg > 0 ? std / avg : 1;
    const consistencyScore = Math.max(0, 1 - cv);

    // Degradation penalty
    const degradationPenalty = degraded
      ? Math.min(0.3, degradationMagnitude)
      : 0;

    // Minimum window penalty
    const minF1 = Math.min(...f1Values);
    const minPenalty = minF1 < 0.3 ? 0.2 : 0;

    const score = Math.max(
      0,
      Math.min(1, consistencyScore - degradationPenalty - minPenalty),
    );

    return score;
  }

  // =========================================================================
  // Statistical helpers
  // =========================================================================

  private mean(values: readonly number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((s, v) => s + v, 0) / values.length;
  }

  private standardDeviation(values: readonly number[]): number {
    if (values.length < 2) return 0;
    const avg = this.mean(values);
    const sumSq = values.reduce((s, v) => s + (v - avg) ** 2, 0);
    return Math.sqrt(sumSq / (values.length - 1));
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(): StabilityAnalysis {
    return Object.freeze({
      rollingF1: Object.freeze([]),
      rollingAccuracy: Object.freeze([]),
      performanceDegradation: false,
      degradationMagnitude: 0,
      stabilityScore: 0,
    });
  }
}
