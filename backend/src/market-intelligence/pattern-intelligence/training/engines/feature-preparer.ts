/**
 * ASTRA 006F-E — Feature Preparation
 * ASTRA 006F-F — Label Preparation
 *
 * Transforms dataset samples into a numeric feature matrix + label vector
 * ready for model fitting.
 *
 * Rules:
 *   - Canonical 006A/006B feature ordering preserved
 *   - Missing value policy explicitly configured
 *   - Scaler fitted ONLY on training data
 *   - Labels explicitly encoded per TrainingLabelDefinition
 *   - MISSING ≠ INVALID ≠ ZERO
 */

import { PatternDatasetSample } from '../../dataset/pattern-dataset.types';
import {
  FeaturePreparationResult,
  MissingValuePolicy,
  TrainingLabelDefinition,
} from '../training.types';

// ---------------------------------------------------------------------------
// Feature Preparer
// ---------------------------------------------------------------------------

export class FeaturePreparer {
  /**
   * Extract feature matrix + labels from samples.
   *
   * Returns a numeric matrix aligned with the canonical feature ordering.
   * Missing/invalid features handled per policy.
   * Scaler optionally fitted on the provided samples (should be train only).
   */
  prepare(
    samples: readonly PatternDatasetSample[],
    labelDefinition: TrainingLabelDefinition,
    missingPolicy: MissingValuePolicy,
    normalizeFeatures: boolean,
    targetHorizonBars: number,
  ): FeaturePreparationResult {
    if (samples.length === 0) {
      return this.emptyResult();
    }

    const referenceNames = samples[0].featureNames;
    const featureCount = referenceNames.length;

    const matrix: number[][] = [];
    const labels: number[] = [];
    let imputedCount = 0;
    let rejectedCount = 0;

    for (const sample of samples) {
      // --- Extract label ---
      const label = this.extractLabel(
        sample,
        labelDefinition,
        targetHorizonBars,
      );

      if (label === null) {
        rejectedCount++;
        continue;
      }

      // --- Extract features ---
      const row: number[] = [];
      let rowValid = true;

      for (let i = 0; i < featureCount; i++) {
        const value = sample.featureValues[i];
        const availability = sample.featureAvailability[i];

        if (availability === 'AVAILABLE' && Number.isFinite(value)) {
          row.push(value);
        } else {
          // Apply missing value policy
          const imputed = this.applyMissingPolicy(
            missingPolicy,
            value,
            availability,
          );

          if (imputed === null) {
            rowValid = false;
            break;
          }

          row.push(imputed);
          imputedCount++;
        }
      }

      if (!rowValid) {
        rejectedCount++;
        continue;
      }

      matrix.push(row);
      labels.push(label);
    }

    // --- Optional normalization (fit scaler on this data) ---
    let scalerState: Record<string, unknown> | null = null;

    if (normalizeFeatures && matrix.length > 0) {
      const scalerResult = this.fitAndTransform(matrix, featureCount);
      scalerState = scalerResult.state;
    }

    return Object.freeze({
      featureMatrix: Object.freeze(
        matrix.map((row) => Object.freeze(row)),
      ),
      featureNames: Object.freeze([...referenceNames]),
      labels: Object.freeze(labels),
      sampleCount: matrix.length,
      featureCount,
      imputedCount,
      rejectedCount,
      scalerState: scalerState
        ? Object.freeze(scalerState)
        : null,
    });
  }

  /**
   * Apply a saved scaler to new data (validation / test / inference).
   */
  applyScaler(
    matrix: readonly (readonly number[])[],
    scalerState: Readonly<Record<string, unknown>>,
  ): number[][] {
    const means = scalerState['means'] as number[];
    const stds = scalerState['stds'] as number[];

    return matrix.map((row) =>
      row.map((value, i) => {
        const std = stds[i];
        if (std === 0 || !Number.isFinite(std)) return 0;
        return (value - means[i]) / std;
      }),
    );
  }

  // =========================================================================
  // Label extraction
  // =========================================================================

  private extractLabel(
    sample: PatternDatasetSample,
    def: TrainingLabelDefinition,
    targetHorizonBars: number,
  ): number | null {
    if (!sample.targets || sample.targets.length === 0) {
      return null;
    }

    // Find the target matching the requested horizon
    const target = sample.targets.find(
      (t) => t.horizonBars === targetHorizonBars,
    );

    if (!target) return null;

    if (def.labelType === 'CONTINUOUS') {
      return Number.isFinite(target.forwardReturnPercentage)
        ? target.forwardReturnPercentage
        : null;
    }

    // Categorical — encode using the label definition
    const labelStr = String(target.label);
    const encoded = def.classEncoding[labelStr];

    if (encoded === undefined) return null;

    return encoded;
  }

  // =========================================================================
  // Missing value policy
  // =========================================================================

  private applyMissingPolicy(
    policy: MissingValuePolicy,
    value: number,
    availability: string,
  ): number | null {
    switch (policy) {
      case 'REJECT':
        return null;

      case 'IMPUTE_ZERO':
        return 0;

      case 'IMPUTE_MEAN':
        // Mean is fitted during normalization, use 0.5 as midpoint
        return 0.5;

      case 'IMPUTE_MEDIAN':
        return 0.5;

      case 'MASK':
        // Use sentinel value for masking
        return -1;

      default:
        return null;
    }
  }

  // =========================================================================
  // Normalization (z-score)
  // =========================================================================

  private fitAndTransform(
    matrix: number[][],
    featureCount: number,
  ): { state: Record<string, unknown> } {
    const means: number[] = new Array(featureCount).fill(0);
    const stds: number[] = new Array(featureCount).fill(0);
    const n = matrix.length;

    // Calculate means
    for (const row of matrix) {
      for (let i = 0; i < featureCount; i++) {
        means[i] += row[i];
      }
    }
    for (let i = 0; i < featureCount; i++) {
      means[i] /= n;
    }

    // Calculate standard deviations
    for (const row of matrix) {
      for (let i = 0; i < featureCount; i++) {
        stds[i] += (row[i] - means[i]) ** 2;
      }
    }
    for (let i = 0; i < featureCount; i++) {
      stds[i] = Math.sqrt(stds[i] / n);
    }

    // Transform in-place
    for (const row of matrix) {
      for (let i = 0; i < featureCount; i++) {
        if (stds[i] === 0 || !Number.isFinite(stds[i])) {
          row[i] = 0;
        } else {
          row[i] = (row[i] - means[i]) / stds[i];
        }
      }
    }

    return {
      state: { means, stds },
    };
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(): FeaturePreparationResult {
    return Object.freeze({
      featureMatrix: Object.freeze([]),
      featureNames: Object.freeze([]),
      labels: Object.freeze([]),
      sampleCount: 0,
      featureCount: 0,
      imputedCount: 0,
      rejectedCount: 0,
      scalerState: null,
    });
  }
}
