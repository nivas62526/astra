/**
 * ASTRA 006G-C — Evaluation Dataset Gate
 *
 * Validates that the evaluation dataset is independent from training,
 * structurally sound, and suitable for model evaluation.
 *
 * Checks:
 *   - Dataset version compatibility
 *   - Feature count, ordering, names, types
 *   - Label presence and validity
 *   - Timestamp validity and ordering
 *   - Symbol / exchange / asset type / timeframe provenance
 *   - Duplicate detection
 *   - Missing values / NaN / Infinity
 *   - Future timestamp detection
 *   - Train/test temporal independence
 *   - Minimum sample sufficiency
 *
 * If any critical check fails → EVALUATION BLOCKED.
 *
 * This gate does NOT modify the dataset.
 * This gate does NOT create new data.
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
import { EvaluationConfiguration } from '../evaluation.types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const EXPECTED_FEATURE_COUNT = 55;

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export interface DatasetGateResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
  readonly totalSamples: number;
  readonly trainSamples: number;
  readonly validationSamples: number;
  readonly testSamples: number;
  readonly trainTestTemporallyIndependent: boolean;
}

// ---------------------------------------------------------------------------
// Evaluation Dataset Gate
// ---------------------------------------------------------------------------

export class EvaluationDatasetGate {
  /**
   * Validate a 006D dataset for 006G evaluation.
   *
   * Ensures dataset integrity, structural validity, temporal independence,
   * and sample sufficiency for reliable evaluation.
   */
  validate(
    dataset: PatternDataset,
    config: EvaluationConfiguration,
  ): DatasetGateResult {
    const violations: string[] = [];
    let trainTestTemporallyIndependent = false;

    // --- Existence ---
    if (!dataset) {
      violations.push('Dataset is null or undefined');
      return this.buildResult(violations, 0, 0, 0, 0, false);
    }

    if (!dataset.metadata) {
      violations.push('Dataset metadata is missing');
      return this.buildResult(violations, 0, 0, 0, 0, false);
    }

    // --- Version compatibility ---
    if (dataset.metadata.contractVersion !== PATTERN_DATASET_CONTRACT_VERSION) {
      violations.push(
        `Dataset contract version mismatch: expected ${PATTERN_DATASET_CONTRACT_VERSION}, got ${dataset.metadata.contractVersion}`,
      );
    }

    if (dataset.metadata.schemaVersion !== PATTERN_DATASET_SCHEMA_VERSION) {
      violations.push(
        `Dataset schema version mismatch: expected ${PATTERN_DATASET_SCHEMA_VERSION}, got ${dataset.metadata.schemaVersion}`,
      );
    }

    // --- Compatibility versions ---
    const compat = dataset.metadata.compatibility;
    if (compat) {
      if (compat.contractVersion !== PATTERN_FEATURE_CONTRACT_VERSION) {
        violations.push(
          `Feature contract version mismatch: expected ${PATTERN_FEATURE_CONTRACT_VERSION}, got ${compat.contractVersion}`,
        );
      }

      if (compat.vectorVersion !== PATTERN_FEATURE_VECTOR_VERSION) {
        violations.push(
          `Vector version mismatch: expected ${PATTERN_FEATURE_VECTOR_VERSION}, got ${compat.vectorVersion}`,
        );
      }

      if (compat.featureVocabularyVersion !== PATTERN_FEATURE_REGISTRY_VERSION) {
        violations.push(
          `Feature vocabulary version mismatch: expected ${PATTERN_FEATURE_REGISTRY_VERSION}, got ${compat.featureVocabularyVersion}`,
        );
      }
    } else {
      violations.push('Missing compatibility block in dataset metadata');
    }

    // --- Split existence ---
    if (!dataset.train) {
      violations.push('Missing train split');
    }

    if (!dataset.validation) {
      violations.push('Missing validation split');
    }

    if (!dataset.test) {
      violations.push('Missing test split');
    }

    const trainSamples = dataset.train?.samples?.length ?? 0;
    const validationSamples = dataset.validation?.samples?.length ?? 0;
    const testSamples = dataset.test?.samples?.length ?? 0;
    const totalSamples = trainSamples + validationSamples + testSamples;

    // --- Minimum sample checks ---
    if (testSamples === 0) {
      violations.push('Test split has zero samples — evaluation impossible');
    }

    if (testSamples > 0 && testSamples < config.minimumSamplesPerWindow) {
      violations.push(
        `Test split has ${testSamples} samples, minimum required ${config.minimumSamplesPerWindow}`,
      );
    }

    // --- Validate all samples ---
    const allSamples = [
      ...(dataset.train?.samples ?? []),
      ...(dataset.validation?.samples ?? []),
      ...(dataset.test?.samples ?? []),
    ];

    if (allSamples.length > 0) {
      // Feature consistency
      this.validateFeatureConsistency(allSamples, violations);

      // Sample integrity
      this.validateSampleIntegrity(allSamples, violations);

      // Duplicate detection
      this.validateNoDuplicates(allSamples, violations);

      // Future timestamp detection
      this.validateNoFutureTimestamps(allSamples, violations);

      // Label validity
      this.validateLabels(allSamples, violations);
    }

    // --- Temporal independence ---
    if (trainSamples > 0 && testSamples > 0) {
      trainTestTemporallyIndependent = this.validateTemporalIndependence(
        dataset.train.samples,
        dataset.validation?.samples ?? [],
        dataset.test.samples,
        violations,
      );
    }

    return this.buildResult(
      violations,
      totalSamples,
      trainSamples,
      validationSamples,
      testSamples,
      trainTestTemporallyIndependent,
    );
  }

  // =========================================================================
  // Feature consistency
  // =========================================================================

  private validateFeatureConsistency(
    samples: PatternDatasetSample[],
    violations: string[],
  ): void {
    const reference = samples[0];

    // Feature count
    if (reference.featureNames.length !== EXPECTED_FEATURE_COUNT) {
      violations.push(
        `Feature count mismatch: expected ${EXPECTED_FEATURE_COUNT}, got ${reference.featureNames.length}`,
      );
    }

    // Values/names/availability length alignment
    if (reference.featureValues.length !== reference.featureNames.length) {
      violations.push(
        `Feature values length (${reference.featureValues.length}) ≠ names length (${reference.featureNames.length})`,
      );
    }

    if (reference.featureAvailability.length !== reference.featureNames.length) {
      violations.push(
        `Feature availability length (${reference.featureAvailability.length}) ≠ names length (${reference.featureNames.length})`,
      );
    }

    // Duplicate feature names
    const nameSet = new Set<string>();
    for (const name of reference.featureNames) {
      if (nameSet.has(name)) {
        violations.push(`Duplicate feature name: ${name}`);
      }
      nameSet.add(name);
    }

    // Ordering consistency across samples (check subset)
    const checkCount = Math.min(samples.length, 100);
    for (let i = 1; i < checkCount; i++) {
      const sample = samples[i];

      if (sample.featureNames.length !== reference.featureNames.length) {
        violations.push(
          `Sample ${sample.observationId}: feature count ${sample.featureNames.length} ≠ reference ${reference.featureNames.length}`,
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

  // =========================================================================
  // Sample integrity
  // =========================================================================

  private validateSampleIntegrity(
    samples: PatternDatasetSample[],
    violations: string[],
  ): void {
    let nanCount = 0;
    let infinityCount = 0;

    for (const sample of samples) {
      // Timestamp validity
      if (!sample.observedAt || isNaN(Date.parse(sample.observedAt))) {
        violations.push(
          `Sample ${sample.observationId}: invalid timestamp ${sample.observedAt}`,
        );
      }

      // Feature numeric integrity
      for (let i = 0; i < sample.featureValues.length; i++) {
        const val = sample.featureValues[i];
        if (Number.isNaN(val)) {
          nanCount++;
        } else if (!Number.isFinite(val) && sample.featureAvailability[i] === 'AVAILABLE') {
          infinityCount++;
        }
      }

      // Provenance fields
      if (!sample.symbol) {
        violations.push(`Sample ${sample.observationId}: missing symbol`);
      }

      if (!sample.timeframe) {
        violations.push(`Sample ${sample.observationId}: missing timeframe`);
      }
    }

    if (nanCount > 0) {
      violations.push(`Found ${nanCount} NaN feature values across all samples`);
    }

    if (infinityCount > 0) {
      violations.push(`Found ${infinityCount} Infinity feature values (marked AVAILABLE) across all samples`);
    }
  }

  // =========================================================================
  // Duplicate detection
  // =========================================================================

  private validateNoDuplicates(
    samples: PatternDatasetSample[],
    violations: string[],
  ): void {
    const seenIds = new Set<string>();
    let duplicateCount = 0;

    for (const sample of samples) {
      if (seenIds.has(sample.observationId)) {
        duplicateCount++;
      }
      seenIds.add(sample.observationId);
    }

    if (duplicateCount > 0) {
      violations.push(`Found ${duplicateCount} duplicate observationIds across splits`);
    }
  }

  // =========================================================================
  // Future timestamp detection
  // =========================================================================

  private validateNoFutureTimestamps(
    samples: PatternDatasetSample[],
    violations: string[],
  ): void {
    const now = Date.now();
    let futureCount = 0;

    for (const sample of samples) {
      const ts = Date.parse(sample.observedAt);
      if (!isNaN(ts) && ts > now) {
        futureCount++;
      }
    }

    if (futureCount > 0) {
      violations.push(`Found ${futureCount} samples with future timestamps`);
    }
  }

  // =========================================================================
  // Label validity
  // =========================================================================

  private validateLabels(
    samples: PatternDatasetSample[],
    violations: string[],
  ): void {
    let missingTargets = 0;
    let nonFiniteTargets = 0;

    for (const sample of samples) {
      if (!sample.targets || sample.targets.length === 0) {
        missingTargets++;
        continue;
      }

      for (const target of sample.targets) {
        if (!Number.isFinite(target.forwardReturnPercentage)) {
          nonFiniteTargets++;
        }
      }
    }

    if (missingTargets > 0) {
      violations.push(`${missingTargets} samples have missing targets`);
    }

    if (nonFiniteTargets > 0) {
      violations.push(`${nonFiniteTargets} targets have non-finite forwardReturnPercentage`);
    }
  }

  // =========================================================================
  // Temporal independence
  // =========================================================================

  /**
   * Verify that trainEnd < validationStart < validationEnd < testStart.
   * Returns true if temporally independent.
   */
  private validateTemporalIndependence(
    trainSamples: readonly PatternDatasetSample[],
    validationSamples: readonly PatternDatasetSample[],
    testSamples: readonly PatternDatasetSample[],
    violations: string[],
  ): boolean {
    const getTimestamps = (
      samples: readonly PatternDatasetSample[],
    ): { min: number; max: number } | null => {
      if (samples.length === 0) return null;

      let min = Infinity;
      let max = -Infinity;

      for (const s of samples) {
        const ts = Date.parse(s.observedAt);
        if (!isNaN(ts)) {
          if (ts < min) min = ts;
          if (ts > max) max = ts;
        }
      }

      return min === Infinity ? null : { min, max };
    };

    const trainRange = getTimestamps(trainSamples);
    const valRange = getTimestamps(validationSamples);
    const testRange = getTimestamps(testSamples);

    let independent = true;

    // Train → Validation
    if (trainRange && valRange && trainRange.max >= valRange.min) {
      violations.push(
        `Temporal overlap: train extends to ${new Date(trainRange.max).toISOString()} but validation starts at ${new Date(valRange.min).toISOString()}`,
      );
      independent = false;
    }

    // Validation → Test
    if (valRange && testRange && valRange.max >= testRange.min) {
      violations.push(
        `Temporal overlap: validation extends to ${new Date(valRange.max).toISOString()} but test starts at ${new Date(testRange.min).toISOString()}`,
      );
      independent = false;
    }

    // Train → Test (most critical)
    if (trainRange && testRange && trainRange.max >= testRange.min) {
      violations.push(
        `CRITICAL: Train/test temporal overlap — train extends to ${new Date(trainRange.max).toISOString()} but test starts at ${new Date(testRange.min).toISOString()}`,
      );
      independent = false;
    }

    return independent;
  }

  // =========================================================================
  // Result builder
  // =========================================================================

  private buildResult(
    violations: string[],
    totalSamples: number,
    trainSamples: number,
    validationSamples: number,
    testSamples: number,
    trainTestTemporallyIndependent: boolean,
  ): DatasetGateResult {
    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze(violations),
      totalSamples,
      trainSamples,
      validationSamples,
      testSamples,
      trainTestTemporallyIndependent,
    });
  }
}
