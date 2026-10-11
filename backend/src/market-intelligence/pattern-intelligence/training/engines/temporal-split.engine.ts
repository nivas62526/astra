/**
 * ASTRA 006F-D — Temporal Split Engine + Leakage Detection
 *
 * Chronological train/validation/test splitting with
 * purge and embargo zones to prevent label-window leakage.
 *
 * NEVER use random splitting for market-pattern learning.
 */

import { PatternDatasetSample } from '../../dataset/pattern-dataset.types';
import {
  LeakageDetectionResult,
  LeakageViolation,
  TemporalSplitResult,
} from '../training.types';

export class TemporalSplitEngine {
  /**
   * Split samples chronologically into train / validation / test.
   *
   * PAST ────────────────────────────────────────→ FUTURE
   * |── TRAIN ──|── PURGE ──|── EMBARGO ──|── VAL ──|── TEST ──|
   */
  split(
    samples: readonly PatternDatasetSample[],
    trainRatio: number,
    validationRatio: number,
    purgeWindowBars: number,
    embargoWindowBars: number,
  ): TemporalSplitResult {
    if (samples.length === 0) {
      return this.emptySplit();
    }

    const sorted = [...samples].sort(
      (a, b) =>
        new Date(a.observedAt).getTime() -
        new Date(b.observedAt).getTime(),
    );

    const total = sorted.length;
    const trainEnd = Math.floor(total * trainRatio);
    const purgeEnd = Math.min(trainEnd + purgeWindowBars, total);
    const embargoEnd = Math.min(purgeEnd + embargoWindowBars, total);
    const validationEnd = Math.min(
      embargoEnd + Math.floor(total * validationRatio),
      total,
    );

    const indexMap = new Map<PatternDatasetSample, number>();
    samples.forEach((s, i) => indexMap.set(s, i));

    const trainIndices: number[] = [];
    const validationIndices: number[] = [];
    const testIndices: number[] = [];
    let purgedCount = 0;
    let embargoedCount = 0;

    for (let i = 0; i < total; i++) {
      const originalIndex = indexMap.get(sorted[i])!;

      if (i < trainEnd) {
        trainIndices.push(originalIndex);
      } else if (i < purgeEnd) {
        purgedCount++;
      } else if (i < embargoEnd) {
        embargoedCount++;
      } else if (i < validationEnd) {
        validationIndices.push(originalIndex);
      } else {
        testIndices.push(originalIndex);
      }
    }

    return Object.freeze({
      trainIndices: Object.freeze(trainIndices),
      validationIndices: Object.freeze(validationIndices),
      testIndices: Object.freeze(testIndices),
      purgedCount,
      embargoedCount,
      trainRange: {
        from: sorted[0]?.observedAt ?? '',
        to: sorted[Math.max(0, trainEnd - 1)]?.observedAt ?? '',
      },
      validationRange: {
        from: sorted[embargoEnd]?.observedAt ?? '',
        to: sorted[Math.max(0, validationEnd - 1)]?.observedAt ?? '',
      },
      testRange: {
        from: sorted[validationEnd]?.observedAt ?? '',
        to: sorted[total - 1]?.observedAt ?? '',
      },
    });
  }

  private emptySplit(): TemporalSplitResult {
    return Object.freeze({
      trainIndices: Object.freeze([]),
      validationIndices: Object.freeze([]),
      testIndices: Object.freeze([]),
      purgedCount: 0,
      embargoedCount: 0,
      trainRange: { from: '', to: '' },
      validationRange: { from: '', to: '' },
      testRange: { from: '', to: '' },
    });
  }
}

// ---------------------------------------------------------------------------
// Leakage Detector
// ---------------------------------------------------------------------------

export class LeakageDetector {
  detect(
    allSamples: readonly PatternDatasetSample[],
    trainIndices: readonly number[],
    validationIndices: readonly number[],
    testIndices: readonly number[],
    lookaheadBars: number,
  ): LeakageDetectionResult {
    const violations: LeakageViolation[] = [];

    this.checkDuplicateAcrossSplits(
      allSamples, trainIndices, validationIndices, testIndices, violations,
    );

    this.checkTemporalOrdering(
      allSamples, trainIndices, validationIndices, violations,
    );

    this.checkTemporalOrdering(
      allSamples, validationIndices, testIndices, violations,
    );

    return Object.freeze({
      clean: violations.length === 0,
      violations: Object.freeze(violations),
    });
  }

  private checkDuplicateAcrossSplits(
    samples: readonly PatternDatasetSample[],
    trainIdx: readonly number[],
    valIdx: readonly number[],
    testIdx: readonly number[],
    violations: LeakageViolation[],
  ): void {
    const trainIds = new Set(trainIdx.map((i) => samples[i].observationId));
    const valIds = new Set(valIdx.map((i) => samples[i].observationId));
    const testIds = new Set(testIdx.map((i) => samples[i].observationId));

    for (const id of valIds) {
      if (trainIds.has(id)) {
        violations.push({
          type: 'DUPLICATE_ACROSS_SPLITS',
          detail: `Observation ${id} appears in both train and validation`,
        });
      }
    }

    for (const id of testIds) {
      if (trainIds.has(id)) {
        violations.push({
          type: 'DUPLICATE_ACROSS_SPLITS',
          detail: `Observation ${id} appears in both train and test`,
        });
      }
      if (valIds.has(id)) {
        violations.push({
          type: 'DUPLICATE_ACROSS_SPLITS',
          detail: `Observation ${id} appears in both validation and test`,
        });
      }
    }
  }

  private checkTemporalOrdering(
    samples: readonly PatternDatasetSample[],
    earlierIdx: readonly number[],
    laterIdx: readonly number[],
    violations: LeakageViolation[],
  ): void {
    if (earlierIdx.length === 0 || laterIdx.length === 0) return;

    const latestEarlier = Math.max(
      ...earlierIdx.map((i) => new Date(samples[i].observedAt).getTime()),
    );
    const earliestLater = Math.min(
      ...laterIdx.map((i) => new Date(samples[i].observedAt).getTime()),
    );

    if (latestEarlier >= earliestLater) {
      violations.push({
        type: 'TEMPORAL_OVERLAP',
        detail: `Temporal overlap: earlier split extends to ${new Date(latestEarlier).toISOString()} but later starts at ${new Date(earliestLater).toISOString()}`,
      });
    }
  }
}
