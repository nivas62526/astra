/**
 * ASTRA 006G-H — Calibration Analysis Engine
 *
 * Calibration answers:
 *   "When the model says it is highly confident,
 *    is it actually correct at approximately that frequency?"
 *
 * This engine:
 *   - Bins predictions by confidence level
 *   - Computes observed frequency vs predicted confidence per bin
 *   - Calculates Expected Calibration Error (ECE)
 *   - Calculates Maximum Calibration Error (MCE)
 *   - Calculates Brier score
 *   - Generates reliability diagram data
 *
 * CRITICAL DISTINCTION:
 *   Model confidence ≠ probability of profit
 *   This engine NEVER renames confidence into guaranteed success probability.
 */

import {
  CalibrationResult,
  CalibrationBin,
  EvaluationConfiguration,
} from '../evaluation.types';

// ---------------------------------------------------------------------------
// Calibration Analysis Engine
// ---------------------------------------------------------------------------

export class CalibrationEngine {
  /**
   * Perform calibration analysis.
   *
   * Groups predictions into confidence bins and compares
   * predicted confidence against observed outcome frequency.
   *
   * @param actualLabels - Ground truth labels
   * @param predictedLabels - Model-predicted labels
   * @param probabilities - Per-sample probability vectors
   * @param config - Evaluation configuration (for bin count)
   */
  analyze(
    actualLabels: readonly number[],
    predictedLabels: readonly number[],
    probabilities: readonly (readonly number[])[],
    config: EvaluationConfiguration,
  ): CalibrationResult {
    const n = actualLabels.length;

    if (n === 0 || probabilities.length !== n) {
      return this.emptyResult();
    }

    const binCount = config.calibrationBins;

    // --- Extract max confidence per sample ---
    const confidences: number[] = [];
    const correct: boolean[] = [];

    for (let i = 0; i < n; i++) {
      const probs = probabilities[i];

      if (!probs || probs.length === 0) {
        confidences.push(0.5); // No confidence info
        correct.push(actualLabels[i] === predictedLabels[i]);
        continue;
      }

      const maxProb = Math.max(...probs);
      confidences.push(maxProb);
      correct.push(actualLabels[i] === predictedLabels[i]);
    }

    // --- Build calibration bins ---
    const bins = this.buildBins(confidences, correct, binCount);

    // --- Calculate ECE and MCE ---
    let ece = 0;
    let mce = 0;

    for (const bin of bins) {
      if (bin.sampleCount === 0) continue;

      const weight = bin.sampleCount / n;
      ece += weight * Math.abs(bin.gap);

      if (Math.abs(bin.gap) > mce) {
        mce = Math.abs(bin.gap);
      }
    }

    // --- Brier score (on max-class probabilities) ---
    let brierSum = 0;

    for (let i = 0; i < n; i++) {
      const target = correct[i] ? 1 : 0;
      const predicted = confidences[i];
      brierSum += (predicted - target) ** 2;
    }

    const brierScore = brierSum / n;

    return Object.freeze({
      bins: Object.freeze(bins),
      expectedCalibrationError: ece,
      maximumCalibrationError: mce,
      brierScore,
      sampleCount: n,
    });
  }

  // =========================================================================
  // Bin construction
  // =========================================================================

  private buildBins(
    confidences: number[],
    correct: boolean[],
    binCount: number,
  ): readonly CalibrationBin[] {
    const bins: CalibrationBin[] = [];

    // Create equal-width bins from 0.5 to 1.0 (for confidence scores)
    // Models typically output 0.5+ as the max probability
    const binWidth = 0.5 / binCount;

    for (let b = 0; b < binCount; b++) {
      const binStart = 0.5 + b * binWidth;
      const binEnd = 0.5 + (b + 1) * binWidth;

      let sumConfidence = 0;
      let correctCount = 0;
      let sampleCount = 0;

      for (let i = 0; i < confidences.length; i++) {
        const c = confidences[i];

        if (c >= binStart && (b === binCount - 1 ? c <= binEnd : c < binEnd)) {
          sumConfidence += c;
          if (correct[i]) correctCount++;
          sampleCount++;
        }
      }

      const meanPredictedConfidence =
        sampleCount > 0 ? sumConfidence / sampleCount : (binStart + binEnd) / 2;

      const observedFrequency =
        sampleCount > 0 ? correctCount / sampleCount : 0;

      const gap = observedFrequency - meanPredictedConfidence;

      bins.push(
        Object.freeze({
          binStart,
          binEnd,
          meanPredictedConfidence,
          observedFrequency,
          sampleCount,
          gap,
        }),
      );
    }

    return Object.freeze(bins);
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(): CalibrationResult {
    return Object.freeze({
      bins: Object.freeze([]),
      expectedCalibrationError: 0,
      maximumCalibrationError: 0,
      brierScore: 1,
      sampleCount: 0,
    });
  }
}
