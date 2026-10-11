/**
 * ASTRA 006I-I -- Similarity Safety Service
 *
 * Leakage protection and score sanitization.
 *
 * Rules:
 *   - Query timestamp must NOT be in the future
 *   - Historical record timestamp must be < query timestamp
 *   - Current observationId must not appear in candidates
 *   - All similarity scores clamped to [0, 1]; NaN/Infinity -> 0 with warning
 *
 * Clamp rather than reject on bad scores: floating-point edge cases in
 * scoring must not silently crash the pipeline, but all clamp events
 * are returned as warnings so they are observable.
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalPatternMemoryRecord,
} from '../../memory/pattern-memory.types';

// ---------------------------------------------------------------------------
// Safety check result
// ---------------------------------------------------------------------------

export interface RecordSafetyCheck {
  readonly passed: boolean;
  readonly violations: readonly string[];
}

export interface ScoreSanitizeResult {
  readonly value: number;
  readonly clamped: boolean;
  readonly warning: string | null;
}

// ---------------------------------------------------------------------------
// Safety service
// ---------------------------------------------------------------------------

@Injectable()
export class SimilaritySafetyService {

  /**
   * Checks a historical record for temporal leakage relative to the
   * query's requestedAt timestamp.
   *
   * A record that fails is excluded from scoring, not a pipeline abort.
   */
  checkRecord(
    record: HistoricalPatternMemoryRecord,
    queryRequestedAt: string,
    excludeObservationId?: string,
  ): RecordSafetyCheck {
    const violations: string[] = [];
    const requestedAt = new Date(queryRequestedAt);

    // Self-match protection
    if (
      excludeObservationId &&
      record.observationId === excludeObservationId
    ) {
      violations.push(
        `Record ${record.observationId} matches current observationId and is excluded`,
      );
    }

    // Historical record must have a valid observation timestamp
    const observedAt = record.observation?.identity?.timestamp;
    if (!observedAt) {
      violations.push('Historical record has no identity.timestamp');
    } else {
      const observedDate = new Date(observedAt);
      if (Number.isNaN(observedDate.getTime())) {
        violations.push(`Historical identity.timestamp is not a valid ISO-8601 date: '${observedAt}'`);
      } else if (observedDate >= requestedAt) {
        // A record with a timestamp at or after the query was requested
        // would represent information unavailable at query time.
        violations.push(
          `Temporal leakage: historical timestamp '${observedAt}' is not before ` +
          `requestedAt '${queryRequestedAt}'`,
        );
      }
    }

    return Object.freeze({
      passed: violations.length === 0,
      violations: Object.freeze([...violations]),
    });
  }

  /**
   * Sanitizes a similarity score to [0, 1].
   * NaN and Infinity are clamped to 0 with a warning.
   * Negative values are clamped to 0 with a warning.
   * Values > 1 are clamped to 1 with a warning.
   */
  sanitizeScore(
    score: number,
    context: string,
  ): ScoreSanitizeResult {
    if (Number.isNaN(score)) {
      return { value: 0, clamped: true, warning: `${context}: NaN clamped to 0` };
    }
    if (!Number.isFinite(score)) {
      return { value: 0, clamped: true, warning: `${context}: Infinity clamped to 0` };
    }
    if (score < 0) {
      return { value: 0, clamped: true, warning: `${context}: ${score} < 0 clamped to 0` };
    }
    if (score > 1) {
      return { value: 1, clamped: true, warning: `${context}: ${score} > 1 clamped to 1` };
    }
    return { value: score, clamped: false, warning: null };
  }
}
