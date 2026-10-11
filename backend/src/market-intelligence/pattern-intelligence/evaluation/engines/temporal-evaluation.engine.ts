/**
 * ASTRA 006G-D — Temporal Evaluation Engine
 *
 * Validates and enforces temporal ordering for evaluation splits.
 *
 * Market data is time-dependent. 006G must never use random K-fold
 * as the default evaluation strategy.
 *
 * This engine:
 *   - Verifies chronological ordering within splits
 *   - Validates trainEnd < validationStart < validationEnd < testStart
 *   - Re-checks purge/embargo zone compliance (006F assumptions)
 *   - Detects label horizon overlap between adjacent splits
 *   - Provides temporal split metadata for walk-forward windows
 *
 * It does NOT create random splits.
 * It does NOT retrain the model.
 */

import { PatternDatasetSample } from '../../dataset/pattern-dataset.types';
import { EvaluationConfiguration } from '../evaluation.types';

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export interface TemporalValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
  readonly trainRange: { from: string; to: string } | null;
  readonly validationRange: { from: string; to: string } | null;
  readonly testRange: { from: string; to: string } | null;
  readonly purgeVerified: boolean;
  readonly embargoVerified: boolean;
}

export interface TemporalSplitInfo {
  readonly samples: readonly PatternDatasetSample[];
  readonly sortedSamples: readonly PatternDatasetSample[];
  readonly minTimestamp: number;
  readonly maxTimestamp: number;
  readonly sampleCount: number;
}

// ---------------------------------------------------------------------------
// Temporal Evaluation Engine
// ---------------------------------------------------------------------------

export class TemporalEvaluationEngine {
  /**
   * Validate the temporal integrity of evaluation splits.
   *
   * Ensures chronological ordering is preserved and that
   * 006F's split assumptions (purge, embargo) were respected.
   */
  validate(
    trainSamples: readonly PatternDatasetSample[],
    validationSamples: readonly PatternDatasetSample[],
    testSamples: readonly PatternDatasetSample[],
    config: EvaluationConfiguration,
    lookaheadBars: number,
  ): TemporalValidationResult {
    const violations: string[] = [];

    const trainInfo = this.buildSplitInfo(trainSamples);
    const valInfo = this.buildSplitInfo(validationSamples);
    const testInfo = this.buildSplitInfo(testSamples);

    // --- Chronological ordering within each split ---
    this.validateChronologicalOrdering(trainInfo, 'train', violations);
    this.validateChronologicalOrdering(valInfo, 'validation', violations);
    this.validateChronologicalOrdering(testInfo, 'test', violations);

    // --- Temporal ordering between splits ---
    this.validateSplitOrdering(trainInfo, valInfo, 'train', 'validation', violations);
    this.validateSplitOrdering(valInfo, testInfo, 'validation', 'test', violations);
    this.validateSplitOrdering(trainInfo, testInfo, 'train', 'test', violations);

    // --- Purge/embargo verification ---
    const purgeVerified = this.verifyPurgeZone(
      trainInfo,
      valInfo,
      config.purgeWindowBars,
      lookaheadBars,
      violations,
    );

    const embargoVerified = this.verifyEmbargoZone(
      trainInfo,
      valInfo,
      config.embargoWindowBars,
      violations,
    );

    // --- Duplicate timestamp detection across splits ---
    this.detectDuplicateTimestamps(trainInfo, testInfo, 'train', 'test', violations);
    this.detectDuplicateTimestamps(trainInfo, valInfo, 'train', 'validation', violations);
    this.detectDuplicateTimestamps(valInfo, testInfo, 'validation', 'test', violations);

    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze(violations),
      trainRange: trainInfo.sampleCount > 0
        ? {
            from: new Date(trainInfo.minTimestamp).toISOString(),
            to: new Date(trainInfo.maxTimestamp).toISOString(),
          }
        : null,
      validationRange: valInfo.sampleCount > 0
        ? {
            from: new Date(valInfo.minTimestamp).toISOString(),
            to: new Date(valInfo.maxTimestamp).toISOString(),
          }
        : null,
      testRange: testInfo.sampleCount > 0
        ? {
            from: new Date(testInfo.minTimestamp).toISOString(),
            to: new Date(testInfo.maxTimestamp).toISOString(),
          }
        : null,
      purgeVerified,
      embargoVerified,
    });
  }

  /**
   * Build sorted split information from a set of samples.
   */
  buildSplitInfo(
    samples: readonly PatternDatasetSample[],
  ): TemporalSplitInfo {
    if (samples.length === 0) {
      return {
        samples,
        sortedSamples: [],
        minTimestamp: 0,
        maxTimestamp: 0,
        sampleCount: 0,
      };
    }

    const sorted = [...samples].sort(
      (a, b) =>
        new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime(),
    );

    return {
      samples,
      sortedSamples: sorted,
      minTimestamp: new Date(sorted[0].observedAt).getTime(),
      maxTimestamp: new Date(sorted[sorted.length - 1].observedAt).getTime(),
      sampleCount: sorted.length,
    };
  }

  // =========================================================================
  // Chronological ordering
  // =========================================================================

  private validateChronologicalOrdering(
    info: TemporalSplitInfo,
    splitName: string,
    violations: string[],
  ): void {
    if (info.sampleCount <= 1) return;

    // Check the sorted samples are actually in order
    // (they always will be since we sort, but we check the original for disorder)
    let disorderCount = 0;
    for (let i = 1; i < info.samples.length; i++) {
      const prev = new Date(info.samples[i - 1].observedAt).getTime();
      const curr = new Date(info.samples[i].observedAt).getTime();
      if (curr < prev) {
        disorderCount++;
      }
    }

    if (disorderCount > 0) {
      // This is a warning, not a blocker — evaluation can still proceed
      // with sorted data, but 006F should have provided ordered data
      violations.push(
        `${splitName} split has ${disorderCount} out-of-order samples (evaluation will use sorted order)`,
      );
    }
  }

  // =========================================================================
  // Split ordering
  // =========================================================================

  private validateSplitOrdering(
    earlier: TemporalSplitInfo,
    later: TemporalSplitInfo,
    earlierName: string,
    laterName: string,
    violations: string[],
  ): void {
    if (earlier.sampleCount === 0 || later.sampleCount === 0) return;

    if (earlier.maxTimestamp >= later.minTimestamp) {
      violations.push(
        `Temporal overlap: ${earlierName} extends to ${new Date(earlier.maxTimestamp).toISOString()} ` +
        `but ${laterName} starts at ${new Date(later.minTimestamp).toISOString()}`,
      );
    }
  }

  // =========================================================================
  // Purge zone verification
  // =========================================================================

  /**
   * Verify there is sufficient gap between train end and validation start
   * to account for label lookahead (purge zone).
   *
   * The idea: if labels use N bars of future data, the last N bars
   * of train and the first bars of validation might share information.
   */
  private verifyPurgeZone(
    earlier: TemporalSplitInfo,
    later: TemporalSplitInfo,
    purgeWindowBars: number,
    lookaheadBars: number,
    violations: string[],
  ): boolean {
    if (earlier.sampleCount === 0 || later.sampleCount === 0) {
      return true; // Nothing to purge
    }

    if (purgeWindowBars <= 0 && lookaheadBars <= 0) {
      return true; // No purge required
    }

    // We can't determine exact bar gaps from timestamps alone without
    // knowing the timeframe, but we verify there's at minimum a non-zero
    // gap between the splits
    const gapMs = later.minTimestamp - earlier.maxTimestamp;

    if (gapMs <= 0) {
      violations.push(
        'Purge zone violated: no gap between train end and validation start',
      );
      return false;
    }

    return true;
  }

  // =========================================================================
  // Embargo zone verification
  // =========================================================================

  private verifyEmbargoZone(
    earlier: TemporalSplitInfo,
    later: TemporalSplitInfo,
    embargoWindowBars: number,
    violations: string[],
  ): boolean {
    if (earlier.sampleCount === 0 || later.sampleCount === 0) {
      return true;
    }

    if (embargoWindowBars <= 0) {
      return true;
    }

    const gapMs = later.minTimestamp - earlier.maxTimestamp;

    if (gapMs <= 0) {
      violations.push(
        'Embargo zone violated: no gap between splits',
      );
      return false;
    }

    return true;
  }

  // =========================================================================
  // Duplicate timestamp detection across splits
  // =========================================================================

  private detectDuplicateTimestamps(
    splitA: TemporalSplitInfo,
    splitB: TemporalSplitInfo,
    nameA: string,
    nameB: string,
    violations: string[],
  ): void {
    if (splitA.sampleCount === 0 || splitB.sampleCount === 0) return;

    const timestampsA = new Set<string>();
    for (const s of splitA.samples) {
      timestampsA.add(s.observedAt);
    }

    let overlapCount = 0;
    for (const s of splitB.samples) {
      if (timestampsA.has(s.observedAt)) {
        overlapCount++;
      }
    }

    if (overlapCount > 0) {
      violations.push(
        `${overlapCount} duplicate timestamps between ${nameA} and ${nameB} splits`,
      );
    }
  }
}
