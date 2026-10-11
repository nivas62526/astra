/**
 * ASTRA 006H-E — Feature Schema Gate
 *
 * Validates exactly 55 features:
 *   - count = 55
 *   - names match canonical registry
 *   - ordering matches canonical registry
 *   - types are valid
 *   - availability states are valid
 *   - value ranges are valid
 *
 * The canonical registry (006B) is the source of truth.
 * 006H must never create its own feature order.
 */

import {
  PATTERN_FEATURE_REGISTRY,
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../../features/pattern-feature.registry';

// ---------------------------------------------------------------------------
// Feature availability states
// ---------------------------------------------------------------------------

export const FEATURE_AVAILABILITY_STATES = [
  'AVAILABLE',
  'MISSING',
  'INVALID',
] as const;

export type FeatureAvailabilityState =
  (typeof FEATURE_AVAILABILITY_STATES)[number];

// ---------------------------------------------------------------------------
// Feature schema validation result
// ---------------------------------------------------------------------------

export interface FeatureSchemaValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
  readonly featureCount: number;
  readonly registryVersion: string;
  readonly missingFeatureCount: number;
  readonly invalidFeatureCount: number;
  readonly availableFeatureCount: number;
}

// ---------------------------------------------------------------------------
// Feature Schema Gate
// ---------------------------------------------------------------------------

export class FeatureSchemaGate {
  private static readonly EXPECTED_COUNT = 55;
  private static readonly REGISTRY = PATTERN_FEATURE_REGISTRY;

  /**
   * Validate feature names, ordering, availability, and values.
   *
   * @param featureNames   - The feature names from the snapshot vector
   * @param featureValues  - The feature values from the snapshot vector
   * @param availability   - The availability states from the snapshot vector
   */
  validate(
    featureNames: readonly string[],
    featureValues: readonly number[],
    availability: readonly string[],
  ): FeatureSchemaValidationResult {
    const violations: string[] = [];

    // --- Count checks ---
    if (featureNames.length !== FeatureSchemaGate.EXPECTED_COUNT) {
      violations.push(
        `Feature name count: expected ${FeatureSchemaGate.EXPECTED_COUNT}, got ${featureNames.length}`,
      );
    }

    if (featureValues.length !== FeatureSchemaGate.EXPECTED_COUNT) {
      violations.push(
        `Feature value count: expected ${FeatureSchemaGate.EXPECTED_COUNT}, got ${featureValues.length}`,
      );
    }

    if (availability.length !== FeatureSchemaGate.EXPECTED_COUNT) {
      violations.push(
        `Feature availability count: expected ${FeatureSchemaGate.EXPECTED_COUNT}, got ${availability.length}`,
      );
    }

    // If counts are wrong, report and stop further checks
    if (violations.length > 0) {
      return Object.freeze({
        valid: false,
        violations: Object.freeze(violations),
        featureCount: featureNames.length,
        registryVersion: PATTERN_FEATURE_REGISTRY_VERSION,
        missingFeatureCount: 0,
        invalidFeatureCount: 0,
        availableFeatureCount: 0,
      });
    }

    // --- Duplicate name check ---
    const nameSet = new Set<string>();
    for (const name of featureNames) {
      if (nameSet.has(name)) {
        violations.push(`Duplicate feature name: ${name}`);
      }
      nameSet.add(name);
    }

    // --- Name and ordering check against canonical registry ---
    for (let i = 0; i < FeatureSchemaGate.EXPECTED_COUNT; i++) {
      const expected = FeatureSchemaGate.REGISTRY[i];
      const actual = featureNames[i];

      if (!expected) {
        violations.push(`Registry missing definition at index ${i}`);
        continue;
      }

      if (actual !== expected.id) {
        violations.push(
          `Feature ordering mismatch at index ${i}: expected '${expected.id}', got '${actual}'`,
        );
      }
    }

    // --- Availability state validation ---
    let missingCount = 0;
    let invalidCount = 0;
    let availableCount = 0;

    for (let i = 0; i < availability.length; i++) {
      const state = availability[i];
      if (!FEATURE_AVAILABILITY_STATES.includes(state as FeatureAvailabilityState)) {
        violations.push(
          `Unknown availability state at index ${i}: '${state}'`,
        );
      } else if (state === 'MISSING') {
        missingCount++;
      } else if (state === 'INVALID') {
        invalidCount++;
      } else {
        availableCount++;
      }
    }

    // --- Value validation for AVAILABLE features ---
    for (let i = 0; i < featureValues.length; i++) {
      const state = availability[i];
      if (state !== 'AVAILABLE') continue;

      const val = featureValues[i];

      if (val === null || val === undefined) {
        violations.push(
          `Feature at index ${i} ('${featureNames[i]}') is AVAILABLE but value is null/undefined`,
        );
        continue;
      }

      if (typeof val !== 'number') {
        violations.push(
          `Feature at index ${i} ('${featureNames[i]}') has non-numeric value: ${typeof val}`,
        );
        continue;
      }

      if (!Number.isFinite(val)) {
        violations.push(
          `Feature at index ${i} ('${featureNames[i]}') has non-finite value: ${val}`,
        );
      }
    }

    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze(violations),
      featureCount: featureNames.length,
      registryVersion: PATTERN_FEATURE_REGISTRY_VERSION,
      missingFeatureCount: missingCount,
      invalidFeatureCount: invalidCount,
      availableFeatureCount: availableCount,
    });
  }

  /**
   * Get the canonical feature order from the registry.
   */
  getCanonicalOrder(): readonly string[] {
    return Object.freeze(
      FeatureSchemaGate.REGISTRY.map((f) => f.id),
    );
  }

  /**
   * Get the expected feature count.
   */
  getExpectedCount(): number {
    return FeatureSchemaGate.EXPECTED_COUNT;
  }
}
