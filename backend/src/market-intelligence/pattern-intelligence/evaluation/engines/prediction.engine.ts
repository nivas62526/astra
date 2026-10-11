/**
 * ASTRA 006G-F — Prediction Evaluation Engine
 *
 * Loads a frozen 006F model artifact, generates predictions against
 * unseen evaluation data, and captures structured prediction records.
 *
 * Rules:
 *   - Do NOT modify predictions after generation
 *   - Do NOT retrain the model
 *   - Do NOT use the test set for any model selection
 *   - Predictions are immutable once generated
 *
 * Each prediction record contains:
 *   observationId, timestamp, actualLabel, predictedLabel,
 *   modelScore, probabilities, symbol, timeframe, regime,
 *   evaluationWindow
 */

import { PatternDatasetSample } from '../../dataset/pattern-dataset.types';
import {
  ModelArtifact,
  TrainingLabelDefinition,
} from '../../training/training.types';
import { ModelProvider, LogisticRegressionProvider } from '../../training/engines/model-provider';
import { FeaturePreparer } from '../../training/engines/feature-preparer';
import { PredictionRecord } from '../evaluation.types';

// ---------------------------------------------------------------------------
// Prediction generation result
// ---------------------------------------------------------------------------

export interface PredictionGenerationResult {
  readonly success: boolean;
  readonly predictions: readonly PredictionRecord[];
  readonly predictedLabels: readonly number[];
  readonly actualLabels: readonly number[];
  readonly probabilities: readonly (readonly number[])[];
  readonly totalSamples: number;
  readonly failedSamples: number;
  readonly failureReason: string | null;
}

// ---------------------------------------------------------------------------
// Prediction Evaluation Engine
// ---------------------------------------------------------------------------

export class PredictionEngine {
  private readonly featurePreparer = new FeaturePreparer();

  /**
   * Generate predictions from a frozen model artifact against evaluation samples.
   *
   * Loads the model from the artifact, preprocesses features using
   * the artifact's saved scaler, and generates immutable predictions.
   *
   * @param artifact - The frozen 006F model artifact
   * @param samples - Evaluation samples (test split)
   * @param labelDefinition - Label definition for extracting actual labels
   * @param targetHorizonBars - Target horizon for label extraction
   */
  generatePredictions(
    artifact: ModelArtifact,
    samples: readonly PatternDatasetSample[],
    labelDefinition: TrainingLabelDefinition,
    targetHorizonBars: number,
  ): PredictionGenerationResult {
    if (samples.length === 0) {
      return this.emptyResult('No evaluation samples provided');
    }

    // --- Load model from artifact ---
    const provider = this.loadModel(artifact);

    if (!provider) {
      return this.emptyResult('Failed to deserialize model from artifact');
    }

    // --- Prepare features and extract labels ---
    const prepared = this.featurePreparer.prepare(
      samples,
      labelDefinition,
      'IMPUTE_ZERO', // Evaluation always uses zero-imputation to match training
      false,          // Don't normalize here — we apply artifact's scaler below
      targetHorizonBars,
    );

    if (prepared.sampleCount === 0) {
      return this.emptyResult('No usable samples after feature preparation');
    }

    // --- Apply artifact's preprocessing (scaler) ---
    let featureMatrix: readonly (readonly number[])[] = prepared.featureMatrix;

    if (artifact.preprocessing && Object.keys(artifact.preprocessing).length > 0) {
      featureMatrix = this.featurePreparer.applyScaler(
        prepared.featureMatrix,
        artifact.preprocessing,
      );
    }

    // --- Generate predictions ---
    let predictedLabels: readonly number[];
    let probabilities: readonly (readonly number[])[];

    try {
      predictedLabels = provider.predict(featureMatrix);
      probabilities = provider.predictProbabilities(featureMatrix);
    } catch (error) {
      return this.emptyResult(
        `Prediction failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    // --- Build prediction records ---
    // We need to map back from prepared indices to original samples.
    // The FeaturePreparer may have rejected some samples, so we need
    // to track which ones survived.
    const predictions: PredictionRecord[] = [];
    const actualLabels = prepared.labels;

    // Build predictions from surviving samples
    // Since FeaturePreparer doesn't expose which samples survived,
    // we reconstruct by re-extracting labels and matching
    let predIndex = 0;
    const usedSamples: PatternDatasetSample[] = [];

    for (const sample of samples) {
      const label = this.extractLabel(sample, labelDefinition, targetHorizonBars);
      if (label === null) continue;

      // Check feature validity (simplified — mirrors FeaturePreparer logic)
      let hasInvalidFeature = false;
      for (let i = 0; i < sample.featureValues.length; i++) {
        if (
          sample.featureAvailability[i] !== 'AVAILABLE' ||
          !Number.isFinite(sample.featureValues[i])
        ) {
          // IMPUTE_ZERO handles this, so it's not actually invalid for this policy
          break;
        }
      }

      if (hasInvalidFeature) continue;

      usedSamples.push(sample);
    }

    // Build records for all predicted samples
    const recordCount = Math.min(
      usedSamples.length,
      predictedLabels.length,
      actualLabels.length,
    );

    for (let i = 0; i < recordCount; i++) {
      const sample = usedSamples[i];
      const probs = probabilities[i] ?? [];
      const maxProb = probs.length > 0 ? Math.max(...probs) : 0;

      predictions.push(
        Object.freeze({
          observationId: sample.observationId,
          timestamp: sample.observedAt,
          actualLabel: actualLabels[i],
          predictedLabel: predictedLabels[i],
          modelScore: maxProb,
          probabilities: Object.freeze([...probs]),
          symbol: sample.symbol,
          timeframe: sample.timeframe,
          regime: this.inferRegime(sample),
          evaluationWindow: 0, // Set by walk-forward engine when applicable
        }),
      );
    }

    const failedSamples = samples.length - predictions.length;

    return Object.freeze({
      success: true,
      predictions: Object.freeze(predictions),
      predictedLabels: Object.freeze([...predictedLabels]),
      actualLabels: Object.freeze([...actualLabels]),
      probabilities: Object.freeze(
        probabilities.map((p) => Object.freeze([...p])),
      ),
      totalSamples: samples.length,
      failedSamples,
      failureReason: null,
    });
  }

  // =========================================================================
  // Model loading
  // =========================================================================

  /**
   * Load and deserialize a model from a 006F artifact.
   * Currently supports LogisticRegressionProvider.
   */
  private loadModel(artifact: ModelArtifact): ModelProvider | null {
    try {
      const algorithm = artifact.metadata.algorithm;
      let provider: ModelProvider;

      switch (algorithm) {
        case 'LOGISTIC_REGRESSION':
          provider = new LogisticRegressionProvider();
          break;

        default:
          // For future model types, add cases here
          return null;
      }

      provider.deserialize(artifact.model);
      return provider;
    } catch {
      return null;
    }
  }

  // =========================================================================
  // Label extraction (mirrors FeaturePreparer logic)
  // =========================================================================

  private extractLabel(
    sample: PatternDatasetSample,
    def: TrainingLabelDefinition,
    targetHorizonBars: number,
  ): number | null {
    if (!sample.targets || sample.targets.length === 0) {
      return null;
    }

    const target = sample.targets.find(
      (t) => t.horizonBars === targetHorizonBars,
    );

    if (!target) return null;

    if (def.labelType === 'CONTINUOUS') {
      return Number.isFinite(target.forwardReturnPercentage)
        ? target.forwardReturnPercentage
        : null;
    }

    const labelStr = String(target.label);
    const encoded = def.classEncoding[labelStr];

    return encoded === undefined ? null : encoded;
  }

  // =========================================================================
  // Regime inference
  // =========================================================================

  /**
   * Infer the market regime from sample features.
   *
   * This is a simplified approach — in production, ASTRA's regime
   * detection system would provide this. For evaluation purposes,
   * we derive a basic regime classification from available features.
   */
  private inferRegime(sample: PatternDatasetSample): string {
    // Look for regime-related features
    const regimeIndex = sample.featureNames.indexOf('regime.market_regime');

    if (regimeIndex >= 0 && sample.featureAvailability[regimeIndex] === 'AVAILABLE') {
      const regimeValue = sample.featureValues[regimeIndex];

      // Map numeric regime values to labels
      if (regimeValue <= -0.5) return 'LOW_VOLATILITY';
      if (regimeValue <= 0.0) return 'RANGING';
      if (regimeValue <= 0.5) return 'TRENDING';
      if (regimeValue <= 1.0) return 'HIGH_VOLATILITY';
      return 'TRANSITION';
    }

    return 'UNKNOWN';
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(reason: string): PredictionGenerationResult {
    return Object.freeze({
      success: false,
      predictions: Object.freeze([]),
      predictedLabels: Object.freeze([]),
      actualLabels: Object.freeze([]),
      probabilities: Object.freeze([]),
      totalSamples: 0,
      failedSamples: 0,
      failureReason: reason,
    });
  }
}
