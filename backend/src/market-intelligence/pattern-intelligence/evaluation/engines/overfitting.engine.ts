/**
 * ASTRA 006G-O — Overfitting Analysis Engine
 *
 * Evaluates whether:
 *   training performance >> validation performance >> test performance
 * indicates overfitting.
 *
 * Tracks:
 *   - Train metric vs validation metric vs test metric
 *   - Train→validation gap
 *   - Validation→test gap
 *   - Train→test gap (generalization gap)
 *   - Severity classification: NONE / MILD / MODERATE / SEVERE
 *
 * Also detects temporal overfitting:
 *   Excellent in early historical periods + poor in recent periods.
 *
 * Large unexplained gaps MUST generate warnings or rejection.
 *
 * This engine does NOT retrain or modify the model.
 */

import {
  OverfittingAnalysis,
  ClassificationMetrics,
  WalkForwardResult,
} from '../evaluation.types';

// ---------------------------------------------------------------------------
// Overfitting severity thresholds
// ---------------------------------------------------------------------------

const MILD_GAP_THRESHOLD = 0.05;
const MODERATE_GAP_THRESHOLD = 0.10;
const SEVERE_GAP_THRESHOLD = 0.20;

// ---------------------------------------------------------------------------
// Overfitting Analysis Engine
// ---------------------------------------------------------------------------

export class OverfittingEngine {
  /**
   * Analyze overfitting by comparing train, validation, and test metrics.
   *
   * @param trainMetrics - Metrics computed on training data (from 006F diagnostics)
   * @param validationMetrics - Metrics computed on validation data
   * @param testMetrics - Metrics computed on test/evaluation data
   * @param metricName - Which metric to use for gap analysis (default: F1)
   */
  analyze(
    trainMetrics: ClassificationMetrics | null,
    validationMetrics: ClassificationMetrics | null,
    testMetrics: ClassificationMetrics | null,
  ): OverfittingAnalysis {
    const trainMetric = trainMetrics?.f1 ?? 0;
    const validationMetric = validationMetrics?.f1 ?? 0;
    const testMetric = testMetrics?.f1 ?? 0;

    // --- Compute gaps ---
    const trainValGap = trainMetric - validationMetric;
    const valTestGap = validationMetric - testMetric;
    const trainTestGap = trainMetric - testMetric;

    // --- Determine severity ---
    // Use the largest gap as the primary indicator
    const maxGap = Math.max(trainTestGap, trainValGap, valTestGap);

    let severity: 'NONE' | 'MILD' | 'MODERATE' | 'SEVERE';
    let overfittingDetected: boolean;

    if (maxGap >= SEVERE_GAP_THRESHOLD) {
      severity = 'SEVERE';
      overfittingDetected = true;
    } else if (maxGap >= MODERATE_GAP_THRESHOLD) {
      severity = 'MODERATE';
      overfittingDetected = true;
    } else if (maxGap >= MILD_GAP_THRESHOLD) {
      severity = 'MILD';
      overfittingDetected = true;
    } else {
      severity = 'NONE';
      overfittingDetected = false;
    }

    return Object.freeze({
      trainMetric,
      validationMetric,
      testMetric,
      trainValGap,
      valTestGap,
      trainTestGap,
      overfittingDetected,
      severity,
    });
  }

  /**
   * Detect temporal overfitting from walk-forward results.
   *
   * Checks if performance is excellent in earlier windows but
   * poor in later windows — the model may have overfit to
   * past market conditions.
   *
   * Returns a warning if the last window's F1 is significantly
   * below the first window's F1.
   */
  detectTemporalOverfitting(
    walkForward: WalkForwardResult,
  ): TemporalOverfittingResult {
    const windows = walkForward.windows;

    if (windows.length < 2) {
      return Object.freeze({
        detected: false,
        earlyF1: 0,
        recentF1: 0,
        drop: 0,
        warning: null,
      });
    }

    const earlyF1 = windows[0].metrics.f1;
    const recentF1 = windows[windows.length - 1].metrics.f1;
    const drop = earlyF1 - recentF1;

    const detected = drop > MODERATE_GAP_THRESHOLD;

    return Object.freeze({
      detected,
      earlyF1,
      recentF1,
      drop,
      warning: detected
        ? `Temporal overfitting suspected: F1 dropped from ${earlyF1.toFixed(3)} (earliest window) to ${recentF1.toFixed(3)} (most recent window), gap = ${drop.toFixed(3)}`
        : null,
    });
  }
}

// ---------------------------------------------------------------------------
// Temporal overfitting result
// ---------------------------------------------------------------------------

export interface TemporalOverfittingResult {
  readonly detected: boolean;
  readonly earlyF1: number;
  readonly recentF1: number;
  readonly drop: number;
  readonly warning: string | null;
}
