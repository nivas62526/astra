/**
 * ASTRA 006H-O — Output Validation Engine
 *
 * Validates the normalized prediction before it proceeds to evidence building.
 *
 * Rejects:
 *   NaN, Infinity, negative probability, probability > 1
 *   unknown class, malformed output, undefined prediction
 *
 * Impossible model output examples:
 *   probability = -0.2 → INVALID_MODEL_OUTPUT
 *   probability = 1.4  → INVALID_MODEL_OUTPUT
 *   confidence = NaN   → INVALID_MODEL_OUTPUT
 *   prediction = undefined → INVALID_MODEL_OUTPUT
 *
 * These must NEVER reach 006E.
 */

import { InferencePrediction } from '../inference.types';

// ---------------------------------------------------------------------------
// Output validation result
// ---------------------------------------------------------------------------

export interface OutputValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Valid class indices
// ---------------------------------------------------------------------------

const VALID_CLASS_INDICES = new Set([0, 1, 2]);
const VALID_CLASS_LABELS = new Set(['NEGATIVE', 'NEUTRAL', 'POSITIVE']);

// ---------------------------------------------------------------------------
// Output Validation Engine
// ---------------------------------------------------------------------------

export class OutputValidationEngine {
  /**
   * Validate all fields of the normalized prediction.
   *
   * A prediction that fails here is returned as INVALID_MODEL_OUTPUT.
   * It must never reach 006E.
   */
  validate(prediction: InferencePrediction | null): OutputValidationResult {
    const violations: string[] = [];

    if (prediction === null || prediction === undefined) {
      return Object.freeze({
        valid: false,
        violations: Object.freeze(['Prediction is null or undefined']),
      });
    }

    // --- Predicted class ---
    if (prediction.predictedClass === null || prediction.predictedClass === undefined) {
      violations.push('predictedClass is null/undefined');
    } else if (!VALID_CLASS_INDICES.has(prediction.predictedClass)) {
      violations.push(
        `predictedClass ${prediction.predictedClass} is not a valid class index (expected 0, 1, or 2)`,
      );
    }

    // --- Predicted label ---
    if (!prediction.predictedLabel || prediction.predictedLabel.trim() === '') {
      violations.push('predictedLabel is empty or missing');
    } else if (!VALID_CLASS_LABELS.has(prediction.predictedLabel)) {
      violations.push(
        `predictedLabel '${prediction.predictedLabel}' is not a known class label`,
      );
    }

    // --- Model score ---
    if (!Number.isFinite(prediction.modelScore)) {
      violations.push(`modelScore is not finite: ${prediction.modelScore}`);
    }

    // --- Model probability ---
    if (prediction.modelProbability !== null) {
      if (!Number.isFinite(prediction.modelProbability)) {
        violations.push(`modelProbability is not finite: ${prediction.modelProbability}`);
      } else if (prediction.modelProbability < 0) {
        violations.push(`modelProbability is negative: ${prediction.modelProbability}`);
      } else if (prediction.modelProbability > 1) {
        violations.push(`modelProbability exceeds 1: ${prediction.modelProbability}`);
      }
    }

    // --- Model confidence ---
    if (!Number.isFinite(prediction.modelConfidence)) {
      violations.push(`modelConfidence is not finite: ${prediction.modelConfidence}`);
    } else if (prediction.modelConfidence < 0) {
      violations.push(`modelConfidence is negative: ${prediction.modelConfidence}`);
    } else if (prediction.modelConfidence > 1) {
      violations.push(`modelConfidence exceeds 1: ${prediction.modelConfidence}`);
    }

    // --- Class scores ---
    if (!prediction.classScores || prediction.classScores.length === 0) {
      violations.push('classScores is empty or missing');
    } else {
      let scoreSum = 0;
      for (let i = 0; i < prediction.classScores.length; i++) {
        const s = prediction.classScores[i];
        if (!Number.isFinite(s)) {
          violations.push(`classScores[${i}] is not finite: ${s}`);
        } else if (s < 0) {
          violations.push(`classScores[${i}] is negative: ${s}`);
        } else if (s > 1) {
          violations.push(`classScores[${i}] exceeds 1: ${s}`);
        }
        scoreSum += s;
      }

      // Scores should approximately sum to 1 (softmax output)
      if (
        prediction.classScores.length > 0 &&
        Math.abs(scoreSum - 1.0) > 0.01
      ) {
        violations.push(
          `classScores do not sum to ~1.0: sum=${scoreSum.toFixed(4)}`,
        );
      }
    }

    // --- Class labels ---
    if (!prediction.classLabels || prediction.classLabels.length === 0) {
      violations.push('classLabels is empty or missing');
    }

    // --- Confidence semantics ---
    if (!prediction.confidenceSemantics) {
      violations.push('confidenceSemantics is missing');
    }

    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze(violations),
    });
  }
}
