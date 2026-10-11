/**
 * ASTRA 006H-R — Inference Quality Engine
 *
 * Calculates the inference quality assessment based on:
 *   - snapshot validity
 *   - data freshness
 *   - feature completeness
 *   - feature validity
 *   - preprocessing integrity
 *   - model integrity
 *   - version compatibility
 *
 * Quality levels:
 *   FULL       — 55/55 features valid
 *   DEGRADED   — 52/55 valid with approved imputation
 *   UNRELIABLE — large missingness / stale data
 *   REJECTED   — invalid critical feature
 *
 * Do NOT confuse this with decision confidence (that's 006E).
 */

import {
  InferenceQuality,
  InferenceQualityLevel,
  SnapshotFreshness,
} from '../inference.types';
import { FeatureSchemaValidationResult } from '../gates/feature-schema.gate';
import { SnapshotValidationResult } from '../gates/snapshot-validation.gate';

// ---------------------------------------------------------------------------
// Quality engine input
// ---------------------------------------------------------------------------

export interface QualityEngineInput {
  readonly snapshotValidation: SnapshotValidationResult;
  readonly featureSchema: FeatureSchemaValidationResult;
  readonly preprocessingIntact: boolean;
  readonly modelIntact: boolean;
  readonly versionsCompatible: boolean;
  readonly maxMissingAllowed: number;
  readonly imputedCount: number;
}

// ---------------------------------------------------------------------------
// Inference Quality Engine
// ---------------------------------------------------------------------------

export class InferenceQualityEngine {
  /**
   * Calculate inference quality level.
   *
   * Uses feature completeness, freshness, and integrity checks.
   * Does NOT produce a decision confidence — that's 006E.
   */
  calculate(input: QualityEngineInput): InferenceQuality {
    const totalFeatures = 55;

    const missingCount = input.featureSchema.missingFeatureCount;
    const invalidCount = input.featureSchema.invalidFeatureCount;
    const availableCount = input.featureSchema.availableFeatureCount;
    const imputedCount = input.imputedCount;

    const featureCoverage = availableCount / totalFeatures;
    const freshness = input.snapshotValidation.freshness ?? 'FRESH';

    const level = this.determineLevel(
      input,
      missingCount,
      invalidCount,
      featureCoverage,
      freshness,
    );

    return Object.freeze({
      level,
      snapshotFreshness: freshness,
      featureCoverage,
      missingFeatureCount: missingCount,
      invalidFeatureCount: invalidCount,
      imputedFeatureCount: imputedCount,
      preprocessingIntact: input.preprocessingIntact,
      modelIntact: input.modelIntact,
      versionCompatible: input.versionsCompatible,
    });
  }

  /**
   * Determine quality level from multiple quality signals.
   */
  private determineLevel(
    input: QualityEngineInput,
    missingCount: number,
    invalidCount: number,
    featureCoverage: number,
    freshness: SnapshotFreshness,
  ): InferenceQualityLevel {
    // Critical failures → REJECTED
    if (!input.modelIntact) return 'REJECTED';
    if (!input.versionsCompatible) return 'REJECTED';
    if (!input.snapshotValidation.valid) return 'REJECTED';
    if (!input.preprocessingIntact) return 'REJECTED';
    if (freshness === 'STALE_REJECTED') return 'REJECTED';

    // Invalid features over threshold → REJECTED
    if (invalidCount > 3) return 'REJECTED';

    // Large missingness → UNRELIABLE
    if (missingCount > input.maxMissingAllowed) return 'UNRELIABLE';
    if (freshness === 'STALE_WARNING') return 'UNRELIABLE';
    if (featureCoverage < 0.8) return 'UNRELIABLE';

    // Moderate missingness with valid imputation → DEGRADED
    if (missingCount > 0 || invalidCount > 0 || input.imputedCount > 0) return 'DEGRADED';

    // All good → FULL
    return 'FULL';
  }
}
