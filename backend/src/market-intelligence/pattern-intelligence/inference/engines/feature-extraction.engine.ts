/**
 * ASTRA 006H-G/H â€” Feature Extraction Engine + Canonical Ordering
 *
 * 006H-G: Extracts the pattern feature vector from the validated snapshot.
 *   Does NOT reconstruct features independently.
 *   Uses the PatternFeatureVector already defined by 006A/006B.
 *
 * 006H-H: Enforces canonical 55-position ordering.
 *   The flow: PatternSnapshot â†’ Registry â†’ Canonical 55 â†’ Model input.
 *   Verifies 55 names, 55 values, 55 availability states.
 */

import {
  PATTERN_FEATURE_REGISTRY,
} from '../../features/pattern-feature.registry';
import { FeatureAvailabilityState } from '../gates/feature-schema.gate';

// ---------------------------------------------------------------------------
// Extraction input â€” what arrives from the snapshot
// ---------------------------------------------------------------------------

export interface SnapshotFeatureData {
  readonly featureNames: readonly string[];
  readonly featureValues: readonly number[];
  readonly featureAvailability: readonly string[];
}

// ---------------------------------------------------------------------------
// Ordered feature vector â€” ready for preprocessing
// ---------------------------------------------------------------------------

export interface OrderedFeatureVector {
  readonly names: readonly string[];
  readonly values: readonly (number | null)[];
  readonly availability: readonly FeatureAvailabilityState[];
  readonly count: number;
  readonly missingCount: number;
  readonly invalidCount: number;
  readonly availableCount: number;
}

// ---------------------------------------------------------------------------
// Extraction result
// ---------------------------------------------------------------------------

export interface FeatureExtractionResult {
  readonly success: boolean;
  readonly vector: OrderedFeatureVector | null;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Feature Extraction Engine
// ---------------------------------------------------------------------------

export class FeatureExtractionEngine {
  private static readonly REGISTRY = PATTERN_FEATURE_REGISTRY;
  private static readonly EXPECTED_COUNT = 55;

  /**
   * Extract and canonically order feature vector from snapshot data.
   *
   * Canonical ordering is enforced from the registry â€” not from the snapshot
   * name order.
   *
   * 006H must never create its own feature order. The registry is authoritative.
   */
  extract(snapshot: SnapshotFeatureData): FeatureExtractionResult {
    const violations: string[] = [];

    // Build nameâ†’index map from snapshot
    // Reject duplicate feature names before building the index map.
    const seenFeatureNames = new Set<string>();
    const duplicateFeatureNames = new Set<string>();

    for (const name of snapshot.featureNames) {
      if (seenFeatureNames.has(name)) {
        duplicateFeatureNames.add(name);
      } else {
        seenFeatureNames.add(name);
      }
    }

    if (duplicateFeatureNames.size > 0) {
      const violations = Array.from(duplicateFeatureNames).map(
        (name) => `Duplicate feature name '${name}' in snapshot`,
      );

      return Object.freeze({
        success: false,
        vector: null,
        violations: Object.freeze(violations),
      });
    }

    const nameIndexMap = new Map<string, number>();
    for (let i = 0; i < snapshot.featureNames.length; i++) {
      nameIndexMap.set(snapshot.featureNames[i], i);
    }
    const orderedValues: (number | null)[] = [];
    const orderedAvailability: FeatureAvailabilityState[] = [];
    const orderedNames: string[] = [];

    let missingCount = 0;
    let invalidCount = 0;
    let availableCount = 0;

    // Iterate registry in canonical order â€” this IS the ordering
    for (const def of FeatureExtractionEngine.REGISTRY) {
      orderedNames.push(def.id);

      const snapshotIdx = nameIndexMap.get(def.id);

      if (snapshotIdx === undefined) {
        // Feature not present in snapshot at all
        orderedValues.push(null);
        orderedAvailability.push('MISSING');
        missingCount++;
        continue;
      }

      const availability = snapshot.featureAvailability[snapshotIdx];
      const value = snapshot.featureValues[snapshotIdx];

      const normalizedAvailability = this.normalizeAvailability(availability);
      orderedAvailability.push(normalizedAvailability);

      if (normalizedAvailability === 'AVAILABLE') {
        if (value === null || value === undefined || !Number.isFinite(value)) {
          // Value claims to be available but is not usable
          orderedValues.push(null);
          orderedAvailability[orderedAvailability.length - 1] = 'INVALID';
          invalidCount++;
          violations.push(
            `Feature '${def.id}' marked AVAILABLE but has non-finite value: ${value}`,
          );
        } else {
          orderedValues.push(value);
          availableCount++;
        }
      } else if (normalizedAvailability === 'MISSING') {
        orderedValues.push(null);
        missingCount++;
      } else {
        // INVALID
        orderedValues.push(null);
        invalidCount++;
      }
    }

    // Final count verification
    if (orderedNames.length !== FeatureExtractionEngine.EXPECTED_COUNT) {
      violations.push(
        `Expected ${FeatureExtractionEngine.EXPECTED_COUNT} features, extracted ${orderedNames.length}`,
      );
    }

    const vector: OrderedFeatureVector = Object.freeze({
      names: Object.freeze(orderedNames),
      values: Object.freeze(orderedValues),
      availability: Object.freeze(orderedAvailability),
      count: orderedNames.length,
      missingCount,
      invalidCount,
      availableCount,
    });

    return Object.freeze({
      success: violations.length === 0,
      vector,
      violations: Object.freeze(violations),
    });
  }

  /**
   * Normalize availability string to known enum.
   */
  private normalizeAvailability(raw: string): FeatureAvailabilityState {
    if (raw === 'AVAILABLE') return 'AVAILABLE';
    if (raw === 'MISSING') return 'MISSING';
    if (raw === 'INVALID') return 'INVALID';
    // Unknown states are treated as MISSING (conservative)
    return 'MISSING';
  }
}
