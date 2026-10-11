/**
 * ASTRA 006H-J/K — Preprocessing Resolver + Application Engine
 *
 * 006H-J: Loads preprocessing parameters from the approved 006F artifact.
 *   NEVER fits preprocessing at inference time.
 *   Uses parameters learned during training.
 *
 * 006H-K: Applies transformations in the exact training order:
 *   raw feature vector
 *     → missing handling (per artifact policy)
 *     → mask handling (if applicable)
 *     → normalization/scaling
 *     → model input vector
 *
 * CRITICAL: Forbidden: newScaler.fit(currentData)
 * Correct:   artifact.scaler.apply(currentVector)
 */

import { MissingValuePolicy } from '../../training/training.types';
import { OrderedFeatureVector } from './feature-extraction.engine';

// ---------------------------------------------------------------------------
// Preprocessing result
// ---------------------------------------------------------------------------

export interface PreprocessingResult {
  readonly success: boolean;
  readonly modelInputVector: readonly number[] | null;
  readonly imputedCount: number;
  readonly maskedCount: number;
  readonly violations: readonly string[];
  readonly preprocessingHash: string;
}

// ---------------------------------------------------------------------------
// Scaler state — deserialized from artifact
// ---------------------------------------------------------------------------

export interface ScalerState {
  readonly means: readonly number[];
  readonly scales: readonly number[];
  readonly featureCount: number;
}

// ---------------------------------------------------------------------------
// Preprocessing parameters — loaded from artifact
// ---------------------------------------------------------------------------

export interface PreprocessingParameters {
  readonly missingValuePolicy: MissingValuePolicy;
  readonly imputationValues: readonly number[] | null; // per-feature imputation values
  readonly featureMask: readonly boolean[] | null;     // which features to use
  readonly scalerEnabled: boolean;
  readonly scaler: ScalerState | null;
  readonly preprocessingVersion: string;
  readonly featureCount: number;
  readonly featureNames: readonly string[];
}

// ---------------------------------------------------------------------------
// Preprocessing Resolver
// ---------------------------------------------------------------------------

export class PreprocessingResolver {
  /**
   * Resolve preprocessing parameters from a model artifact.
   *
   * Extracts scaler, imputation, and masking parameters.
   * NEVER fits new parameters.
   */
  resolve(
    artifactPreprocessing: Readonly<Record<string, unknown>>,
    artifactMetadata: { featureCount: number; featureNames: readonly string[] },
  ): PreprocessingParameters | null {
    try {
      const policy = (artifactPreprocessing['missingValuePolicy'] ?? 'REJECT') as MissingValuePolicy;
      const preprocessingVersion = (artifactPreprocessing['preprocessingVersion'] ?? '') as string;
      const scalerEnabled = Boolean(artifactPreprocessing['scalerEnabled'] ?? false);

      // Resolve scaler if enabled
      let scaler: ScalerState | null = null;
      if (scalerEnabled && artifactPreprocessing['scaler']) {
        const rawScaler = artifactPreprocessing['scaler'] as Record<string, unknown>;
        const means = rawScaler['means'] as number[];
        const scales = rawScaler['scales'] as number[];
        const featureCount = rawScaler['featureCount'] as number;

        if (!means || !scales || featureCount === undefined) {
          return null;
        }

        // Validate scaler parameters are finite
        for (let i = 0; i < means.length; i++) {
          if (!Number.isFinite(means[i])) return null;
        }
        for (let i = 0; i < scales.length; i++) {
          if (!Number.isFinite(scales[i]) || scales[i] === 0) return null;
        }

        scaler = Object.freeze({ means, scales, featureCount });
      }

      // Resolve imputation values
      const rawImputation = artifactPreprocessing['imputationValues'] ?? null;
      const imputationValues = rawImputation ? (rawImputation as number[]) : null;

      // Resolve feature mask
      const rawMask = artifactPreprocessing['featureMask'] ?? null;
      const featureMask = rawMask ? (rawMask as boolean[]) : null;

      return Object.freeze({
        missingValuePolicy: policy,
        imputationValues,
        featureMask,
        scalerEnabled,
        scaler,
        preprocessingVersion,
        featureCount: artifactMetadata.featureCount,
        featureNames: artifactMetadata.featureNames,
      });
    } catch {
      return null;
    }
  }

  /**
   * Validate that resolved parameters are internally consistent.
   */
  validateParameters(params: PreprocessingParameters): readonly string[] {
    const violations: string[] = [];

    if (params.featureCount !== 55) {
      violations.push(
        `Preprocessing feature count: expected 55, got ${params.featureCount}`,
      );
    }

    if (params.scalerEnabled && !params.scaler) {
      violations.push('Scaler enabled but scaler state is missing');
    }

    if (params.scaler) {
      if (params.scaler.means.length !== params.featureCount) {
        violations.push(
          `Scaler means count mismatch: expected ${params.featureCount}, got ${params.scaler.means.length}`,
        );
      }
      if (params.scaler.scales.length !== params.featureCount) {
        violations.push(
          `Scaler scales count mismatch: expected ${params.featureCount}, got ${params.scaler.scales.length}`,
        );
      }
      if (params.scaler.featureCount !== params.featureCount) {
        violations.push(
          `Scaler featureCount mismatch: expected ${params.featureCount}, got ${params.scaler.featureCount}`,
        );
      }
    }

    if (params.imputationValues && params.imputationValues.length !== params.featureCount) {
      violations.push(
        `Imputation values count mismatch: expected ${params.featureCount}, got ${params.imputationValues.length}`,
      );
    }

    if (params.featureMask && params.featureMask.length !== params.featureCount) {
      violations.push(
        `Feature mask count mismatch: expected ${params.featureCount}, got ${params.featureMask.length}`,
      );
    }

    return Object.freeze(violations);
  }
}

// ---------------------------------------------------------------------------
// Preprocessing Application Engine
// ---------------------------------------------------------------------------

export class PreprocessingEngine {
  /**
   * Apply preprocessing transformations to the ordered feature vector.
   *
   * Order (artifact-defined):
   *   1. Missing feature handling (per policy)
   *   2. Mask handling (if applicable)
   *   3. Normalization/scaling
   *
   * NEVER fits at inference time.
   */
  apply(
    vector: OrderedFeatureVector,
    params: PreprocessingParameters,
  ): PreprocessingResult {
    const violations: string[] = [];

    // Step 1: Work with mutable copy
    const workingValues: number[] = new Array(vector.count).fill(0);
    let imputedCount = 0;
    let maskedCount = 0;

    for (let i = 0; i < vector.count; i++) {
      const avail = vector.availability[i];
      const rawVal = vector.values[i];

      if (avail === 'AVAILABLE' && rawVal !== null && Number.isFinite(rawVal)) {
        workingValues[i] = rawVal;
      } else if (avail === 'MISSING' || rawVal === null) {
        // Apply missing value policy
        const imputed = this.handleMissing(i, params, violations);
        if (imputed === null) {
          return Object.freeze({
            success: false,
            modelInputVector: null,
            imputedCount,
            maskedCount,
            violations: Object.freeze(violations),
            preprocessingHash: '',
          });
        }
        workingValues[i] = imputed;
        imputedCount++;
      } else if (avail === 'INVALID') {
        // INVALID follows the artifact policy for unsupported feature
        const imputed = this.handleInvalid(i, params, violations);
        if (imputed === null) {
          return Object.freeze({
            success: false,
            modelInputVector: null,
            imputedCount,
            maskedCount,
            violations: Object.freeze(violations),
            preprocessingHash: '',
          });
        }
        workingValues[i] = imputed;
        imputedCount++;
      }
    }

    // Step 2: Feature mask (if applicable)
    let finalValues = workingValues;
    if (params.featureMask) {
      finalValues = [];
      for (let i = 0; i < workingValues.length; i++) {
        if (params.featureMask[i]) {
          finalValues.push(workingValues[i]);
        } else {
          maskedCount++;
        }
      }
    }

    // Step 3: Normalization/scaling
    if (params.scalerEnabled && params.scaler) {
      const scaler = params.scaler;
      const expectedLen = params.featureMask
        ? params.featureMask.filter(Boolean).length
        : params.featureCount;

      if (finalValues.length !== expectedLen) {
        violations.push(
          `Scaler dimension mismatch: expected ${expectedLen}, got ${finalValues.length}`,
        );
        return Object.freeze({
          success: false,
          modelInputVector: null,
          imputedCount,
          maskedCount,
          violations: Object.freeze(violations),
          preprocessingHash: '',
        });
      }

      // Apply standard scaling: (x - mean) / scale
      // Use scaler from the artifact — NEVER refit
      for (let i = 0; i < finalValues.length; i++) {
        const scalerIdx = params.featureMask
          ? this.getScalerIndex(i, params.featureMask)
          : i;

        if (scalerIdx !== null && scalerIdx < scaler.means.length) {
          finalValues[i] = (finalValues[i] - scaler.means[scalerIdx]) / scaler.scales[scalerIdx];
        }
      }
    }

    // Step 4: Post-preprocessing validation
    for (let i = 0; i < finalValues.length; i++) {
      if (!Number.isFinite(finalValues[i])) {
        violations.push(
          `Post-preprocessing value at index ${i} is non-finite: ${finalValues[i]}`,
        );
      }
    }

    if (violations.length > 0) {
      return Object.freeze({
        success: false,
        modelInputVector: null,
        imputedCount,
        maskedCount,
        violations: Object.freeze(violations),
        preprocessingHash: '',
      });
    }

    const hash = this.computeHash(finalValues);

    return Object.freeze({
      success: true,
      modelInputVector: Object.freeze(finalValues),
      imputedCount,
      maskedCount,
      violations: Object.freeze([]),
      preprocessingHash: hash,
    });
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private handleMissing(
    idx: number,
    params: PreprocessingParameters,
    violations: string[],
  ): number | null {
    switch (params.missingValuePolicy) {
      case 'REJECT':
        violations.push(
          `Missing feature at index ${idx} — policy is REJECT`,
        );
        return null;

      case 'IMPUTE_ZERO':
        return 0;

      case 'IMPUTE_MEAN':
      case 'IMPUTE_MEDIAN': {
        if (!params.imputationValues || params.imputationValues[idx] === undefined) {
          violations.push(
            `Imputation value missing for index ${idx} (policy: ${params.missingValuePolicy})`,
          );
          return null;
        }
        const val = params.imputationValues[idx];
        if (!Number.isFinite(val)) {
          violations.push(
            `Imputation value at index ${idx} is non-finite: ${val}`,
          );
          return null;
        }
        return val;
      }

      case 'MASK':
        // MASK is handled in step 2 (feature mask)
        return 0;

      default:
        violations.push(`Unknown missing value policy: ${params.missingValuePolicy}`);
        return null;
    }
  }

  private handleInvalid(
    idx: number,
    params: PreprocessingParameters,
    violations: string[],
  ): number | null {
    // Invalid features follow the same policy as missing, unless unsupported
    switch (params.missingValuePolicy) {
      case 'REJECT':
        violations.push(
          `Invalid feature at index ${idx} — policy is REJECT (INVALID_FEATURE)`,
        );
        return null;

      case 'IMPUTE_ZERO':
        return 0;

      case 'IMPUTE_MEAN':
      case 'IMPUTE_MEDIAN': {
        if (!params.imputationValues || params.imputationValues[idx] === undefined) {
          violations.push(
            `Imputation value missing for invalid feature at index ${idx}`,
          );
          return null;
        }
        const val = params.imputationValues[idx];
        if (!Number.isFinite(val)) {
          violations.push(
            `Imputation value at index ${idx} is non-finite: ${val}`,
          );
          return null;
        }
        return val;
      }

      case 'MASK':
        return 0;

      default:
        violations.push(
          `INVALID_FEATURE at index ${idx}: unsupported policy ${params.missingValuePolicy}`,
        );
        return null;
    }
  }

  private getScalerIndex(
    maskedIdx: number,
    featureMask: readonly boolean[],
  ): number | null {
    let count = 0;
    for (let i = 0; i < featureMask.length; i++) {
      if (featureMask[i]) {
        if (count === maskedIdx) return i;
        count++;
      }
    }
    return null;
  }

  /**
   * FNV-1a hash of the preprocessing output for reproducibility tracking.
   */
  private computeHash(values: readonly number[]): string {
    let hash = 0x811c9dc5;
    const str = values.join(',');
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }
}
