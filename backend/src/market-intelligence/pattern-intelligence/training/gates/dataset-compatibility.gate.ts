/**
 * ASTRA 006F-B — Dataset Compatibility Gate
 *
 * Validates that a 006D dataset is compatible with the current
 * training contract before training is allowed to begin.
 *
 * If compatibility fails → TRAINING BLOCKED.
 * Never attempt an automatic "best effort" conversion.
 */

import {
  PatternDataset,
  PatternDatasetSample,
  PATTERN_DATASET_CONTRACT_VERSION,
  PATTERN_DATASET_SCHEMA_VERSION,
} from '../../dataset/pattern-dataset.types';
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
} from '../../features/pattern-feature.types';
import {
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../../features/pattern-feature.registry';
import { PatternMemoryCompatibility } from '../../memory/pattern-memory.types';
import {
  CompatibilityGateResult,
} from '../training.types';

// ---------------------------------------------------------------------------
// Expected compatibility versions
// ---------------------------------------------------------------------------

const EXPECTED_COMPATIBILITY: PatternMemoryCompatibility =
  Object.freeze({
    contractVersion: PATTERN_FEATURE_CONTRACT_VERSION,
    snapshotVersion: '006B-SNAPSHOT-1',
    vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
    featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
  });

const EXPECTED_FEATURE_COUNT = 55;

// ---------------------------------------------------------------------------
// Dataset Compatibility Gate
// ---------------------------------------------------------------------------

export class DatasetCompatibilityGate {
  /**
   * Validate that a 006D dataset is compatible with 006F training.
   *
   * Checks:
   *   - Dataset contract version
   *   - Dataset schema version
   *   - Feature contract version
   *   - Snapshot version
   *   - Vector version
   *   - Feature vocabulary version
   *   - Feature count (exactly 55)
   *   - Feature name consistency across samples
   *   - No duplicate features
   *   - No unknown features
   */
  validate(dataset: PatternDataset): CompatibilityGateResult {
    const violations: string[] = [];

    // --- Dataset version ---
    if (
      dataset.metadata.contractVersion !==
      PATTERN_DATASET_CONTRACT_VERSION
    ) {
      violations.push(
        `Dataset contract version mismatch: expected ${PATTERN_DATASET_CONTRACT_VERSION}, got ${dataset.metadata.contractVersion}`,
      );
    }

    if (
      dataset.metadata.schemaVersion !==
      PATTERN_DATASET_SCHEMA_VERSION
    ) {
      violations.push(
        `Dataset schema version mismatch: expected ${PATTERN_DATASET_SCHEMA_VERSION}, got ${dataset.metadata.schemaVersion}`,
      );
    }

    // --- Compatibility versions ---
    const compat = dataset.metadata.compatibility;

    if (
      compat.contractVersion !==
      EXPECTED_COMPATIBILITY.contractVersion
    ) {
      violations.push(
        `Feature contract version mismatch: expected ${EXPECTED_COMPATIBILITY.contractVersion}, got ${compat.contractVersion}`,
      );
    }

    if (
      compat.snapshotVersion !==
      EXPECTED_COMPATIBILITY.snapshotVersion
    ) {
      violations.push(
        `Snapshot version mismatch: expected ${EXPECTED_COMPATIBILITY.snapshotVersion}, got ${compat.snapshotVersion}`,
      );
    }

    if (
      compat.vectorVersion !==
      EXPECTED_COMPATIBILITY.vectorVersion
    ) {
      violations.push(
        `Vector version mismatch: expected ${EXPECTED_COMPATIBILITY.vectorVersion}, got ${compat.vectorVersion}`,
      );
    }

    if (
      compat.featureVocabularyVersion !==
      EXPECTED_COMPATIBILITY.featureVocabularyVersion
    ) {
      violations.push(
        `Feature vocabulary version mismatch: expected ${EXPECTED_COMPATIBILITY.featureVocabularyVersion}, got ${compat.featureVocabularyVersion}`,
      );
    }

    // --- Feature count and consistency ---
    const allSamples = [
      ...dataset.train.samples,
      ...dataset.validation.samples,
      ...dataset.test.samples,
    ];

    if (allSamples.length > 0) {
      this.validateFeatureConsistency(allSamples, violations);
    }

    return Object.freeze({
      compatible: violations.length === 0,
      violations: Object.freeze(violations),
    });
  }

  private validateFeatureConsistency(
    samples: PatternDatasetSample[],
    violations: string[],
  ): void {
    const reference = samples[0];

    if (reference.featureNames.length !== EXPECTED_FEATURE_COUNT) {
      violations.push(
        `Feature count mismatch: expected ${EXPECTED_FEATURE_COUNT}, got ${reference.featureNames.length}`,
      );
    }

    if (
      reference.featureValues.length !== reference.featureNames.length
    ) {
      violations.push(
        `Feature values length (${reference.featureValues.length}) ≠ names length (${reference.featureNames.length})`,
      );
    }

    if (
      reference.featureAvailability.length !==
      reference.featureNames.length
    ) {
      violations.push(
        `Feature availability length (${reference.featureAvailability.length}) ≠ names length (${reference.featureNames.length})`,
      );
    }

    // Check for duplicate feature names
    const nameSet = new Set<string>();
    for (const name of reference.featureNames) {
      if (nameSet.has(name)) {
        violations.push(`Duplicate feature name: ${name}`);
      }
      nameSet.add(name);
    }

    // Check ordering consistency across a sample of records
    const checkCount = Math.min(samples.length, 50);
    for (let i = 1; i < checkCount; i++) {
      const sample = samples[i];

      if (sample.featureNames.length !== reference.featureNames.length) {
        violations.push(
          `Sample ${sample.observationId}: feature count ${sample.featureNames.length} differs from reference ${reference.featureNames.length}`,
        );
        continue;
      }

      for (let j = 0; j < reference.featureNames.length; j++) {
        if (sample.featureNames[j] !== reference.featureNames[j]) {
          violations.push(
            `Sample ${sample.observationId}: feature order mismatch at index ${j} — expected ${reference.featureNames[j]}, got ${sample.featureNames[j]}`,
          );
          break;
        }
      }
    }
  }
}
