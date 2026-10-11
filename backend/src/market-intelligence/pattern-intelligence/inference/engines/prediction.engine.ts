/**
 * ASTRA 006H-L/M — Model Runtime + Prediction Normalization
 *
 * 006H-L: Loads the approved serialized model via the ModelProvider abstraction.
 *   Uses the existing ModelProvider interface from 006F.
 *   Does NOT create a second model runtime.
 *
 * 006H-M: Normalizes provider output into the canonical InferencePrediction.
 *   Different providers may return class, probability, logit, score, or vector.
 *   006H normalizes them to the canonical contract.
 *   Raw provider output is preserved in metadata.
 */

import {
  ModelProvider,
} from '../../training/engines/model-provider';
import { ModelArtifact } from '../../training/training.types';
import {
  InferencePrediction,
  ConfidenceSemantics,
} from '../inference.types';

// ---------------------------------------------------------------------------
// Raw provider output — before normalization
// ---------------------------------------------------------------------------

export interface RawProviderOutput {
  readonly predictedClass: number;
  readonly classScores: readonly number[];
  readonly classProbabilities: readonly number[] | null;
  readonly providerMetadata: Readonly<Record<string, unknown>>;
}

// ---------------------------------------------------------------------------
// Prediction engine result
// ---------------------------------------------------------------------------

export interface PredictionEngineResult {
  readonly success: boolean;
  readonly raw: RawProviderOutput | null;
  readonly prediction: InferencePrediction | null;
  readonly durationMs: number;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Model Runtime (006H-L)
// ---------------------------------------------------------------------------

export class ModelRuntime {
  /**
   * Deserialize and run prediction using the approved artifact.
   *
   * The model runtime ONLY receives the inference vector and context required.
   * No access to: future market data, historical labels, test labels.
   *
   * @param artifact  - Approved model artifact from 006F
   * @param provider  - Instantiated ModelProvider (same abstraction as 006F)
   * @param inputVector - Pre-processed feature vector
   */
  predict(
    artifact: ModelArtifact,
    provider: ModelProvider,
    inputVector: readonly number[],
  ): PredictionEngineResult {
    const start = Date.now();

    try {
      // Deserialize the model from artifact
      provider.deserialize(artifact.model);

      // Single-sample prediction (wrapped in array for provider interface)
      const features = [inputVector as number[]];

      const predictions = provider.predict(features);
      const probabilities = provider.predictProbabilities(features);

      if (!predictions || predictions.length === 0) {
        return this.failure('Model returned empty predictions', start);
      }

      const predictedClass = predictions[0];
      const classProbs = probabilities?.[0] ?? null;

      // Validate prediction
      if (predictedClass === null || predictedClass === undefined) {
        return this.failure('Model returned null/undefined predicted class', start);
      }

      const providerMeta = provider.getMetadata();

      const raw: RawProviderOutput = Object.freeze({
        predictedClass,
        classScores: classProbs ?? [],
        classProbabilities: classProbs,
        providerMetadata: Object.freeze({
          family: providerMeta.family,
          algorithm: providerMeta.algorithm,
          featureCount: providerMeta.featureCount,
          classCount: providerMeta.classCount,
        }),
      });

      return Object.freeze({
        success: true,
        raw,
        prediction: null, // Normalization is a separate step
        durationMs: Date.now() - start,
        violations: Object.freeze([]),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return this.failure(`Model prediction failed: ${message}`, start);
    }
  }

  private failure(reason: string, start: number): PredictionEngineResult {
    return Object.freeze({
      success: false,
      raw: null,
      prediction: null,
      durationMs: Date.now() - start,
      violations: Object.freeze([reason]),
    });
  }
}

// ---------------------------------------------------------------------------
// Prediction Normalizer (006H-M)
// ---------------------------------------------------------------------------

/**
 * Maps numeric class index to label string using the label definition.
 */
const CLASS_LABELS: Record<number, string> = {
  0: 'NEGATIVE',
  1: 'NEUTRAL',
  2: 'POSITIVE',
};

const ALL_CLASS_LABELS = ['NEGATIVE', 'NEUTRAL', 'POSITIVE'];

export class PredictionNormalizer {
  /**
   * Normalize raw provider output into canonical InferencePrediction.
   *
   * Distinction preserved:
   *   probability: P(class | features) — calibrated
   *   confidence: model confidence — may be uncalibrated score
   *
   * If semantics are unknown: UNKNOWN (not fabricated).
   */
  normalize(
    raw: RawProviderOutput,
    artifact: ModelArtifact,
    defaultSemantics: ConfidenceSemantics,
  ): InferencePrediction {
    const classLabels = ALL_CLASS_LABELS;
    const predictedLabel = CLASS_LABELS[raw.predictedClass] ?? 'UNKNOWN';

    // Determine semantics from artifact or default
    const semantics: ConfidenceSemantics =
      (artifact.metadata.configuration as unknown as Record<string, unknown>)['confidenceSemantics'] as ConfidenceSemantics
      ?? defaultSemantics;

    // Class scores (softmax probabilities from logistic regression)
    const classScores = raw.classScores.length > 0
      ? [...raw.classScores]
      : classLabels.map((_, i) => (i === raw.predictedClass ? 1.0 : 0.0));

    // Model score = max class score
    const modelScore = Math.max(...classScores, 0);

    // Probability: only if we have softmax output (calibrated interpretation)
    const modelProbability =
      raw.classProbabilities && raw.classProbabilities.length > 0
        ? (raw.classProbabilities[raw.predictedClass] ?? null)
        : null;

    // Confidence = max class score (this is an uncalibrated score for LR)
    const modelConfidence = modelScore;

    return Object.freeze({
      predictedClass: raw.predictedClass,
      predictedLabel,
      classScores: Object.freeze(classScores),
      classLabels: Object.freeze(classLabels),
      modelScore,
      modelProbability,
      modelConfidence,
      confidenceSemantics: semantics,
    });
  }
}
