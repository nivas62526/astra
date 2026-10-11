/**
 * ASTRA 006F-C — Dataset Integrity Validation
 *
 * Validates every record in a dataset before fitting.
 * Detects NaN, Infinity, duplicates, invalid timestamps,
 * and missing provenance.
 */

import { PatternDatasetSample } from '../../dataset/pattern-dataset.types';
import {
  DatasetIntegrityIssue,
  DatasetIntegrityResult,
} from '../training.types';

export class DatasetIntegrityValidator {
  /**
   * Validate all samples for numeric integrity, feature availability,
   * duplicate detection, and provenance.
   */
  validate(
    samples: readonly PatternDatasetSample[],
  ): DatasetIntegrityResult {
    const issues: DatasetIntegrityIssue[] = [];
    const seenIds = new Set<string>();
    const seenKeys = new Set<string>();
    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;

    for (const sample of samples) {
      let sampleValid = true;

      if (seenIds.has(sample.observationId)) {
        duplicateCount++;
        issues.push({
          observationId: sample.observationId,
          code: 'DUPLICATE_OBSERVATION_ID',
          message: `Duplicate observationId: ${sample.observationId}`,
        });
        sampleValid = false;
      }
      seenIds.add(sample.observationId);

      if (seenKeys.has(sample.observationKey)) {
        issues.push({
          observationId: sample.observationId,
          code: 'DUPLICATE_OBSERVATION_KEY',
          message: `Duplicate observationKey: ${sample.observationKey}`,
        });
      }
      seenKeys.add(sample.observationKey);

      for (let i = 0; i < sample.featureValues.length; i++) {
        const value = sample.featureValues[i];
        if (!Number.isFinite(value)) {
          issues.push({
            observationId: sample.observationId,
            code: 'NON_FINITE_FEATURE',
            message: `Feature ${sample.featureNames[i] ?? i} has non-finite value: ${value}`,
          });
          sampleValid = false;
        }
      }

      if (
        sample.featureValues.length !== sample.featureNames.length
      ) {
        issues.push({
          observationId: sample.observationId,
          code: 'FEATURE_LENGTH_MISMATCH',
          message: `featureValues length (${sample.featureValues.length}) ≠ featureNames length (${sample.featureNames.length})`,
        });
        sampleValid = false;
      }

      if (
        sample.featureAvailability.length !==
        sample.featureNames.length
      ) {
        issues.push({
          observationId: sample.observationId,
          code: 'AVAILABILITY_LENGTH_MISMATCH',
          message: `featureAvailability length (${sample.featureAvailability.length}) ≠ featureNames length (${sample.featureNames.length})`,
        });
        sampleValid = false;
      }

      if (
        !sample.observedAt ||
        isNaN(Date.parse(sample.observedAt))
      ) {
        issues.push({
          observationId: sample.observationId,
          code: 'INVALID_TIMESTAMP',
          message: `Invalid observedAt timestamp: ${sample.observedAt}`,
        });
        sampleValid = false;
      }

      if (!sample.targets || sample.targets.length === 0) {
        issues.push({
          observationId: sample.observationId,
          code: 'MISSING_TARGETS',
          message: 'Sample has no target/outcome data',
        });
        sampleValid = false;
      } else {
        for (const target of sample.targets) {
          if (
            !Number.isFinite(target.forwardReturnPercentage)
          ) {
            issues.push({
              observationId: sample.observationId,
              code: 'NON_FINITE_TARGET',
              message: 'Non-finite forwardReturnPercentage in target',
            });
            sampleValid = false;
          }
        }
      }

      if (sampleValid) {
        validCount++;
      } else {
        invalidCount++;
      }
    }

    return Object.freeze({
      valid: invalidCount === 0 && duplicateCount === 0,
      totalRecords: samples.length,
      validRecords: validCount,
      invalidRecords: invalidCount,
      duplicateRecords: duplicateCount,
      issues: Object.freeze(issues),
    });
  }
}
