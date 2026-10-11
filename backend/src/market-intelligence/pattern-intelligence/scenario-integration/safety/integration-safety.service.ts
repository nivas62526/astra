/**
 * ASTRA 006J-D -- Integration Temporal Safety Gate
 *
 * A second-layer safety check at the integration boundary.
 * 006I already has its own leakage protection. 006J adds
 * integration-level enforcement before evidence reaches 006E.
 *
 * Rules:
 *   1. Historical evidence timestamp must be < requestedAt
 *   2. Self-match: historical evidence must not reference current observationId
 *   3. NaN/Infinity in scores -> sanitize (do not abort the pipeline)
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalSimilarityEvidence,
  HistoricalSimilarityMatch,
} from '../../similarity/similarity.types';

import { IntegrationFailure } from '../scenario-integration.types';

// ---------------------------------------------------------------------------
// Safety result
// ---------------------------------------------------------------------------

export interface IntegrationSafetyResult {
  readonly safe: boolean;
  readonly failures: readonly IntegrationFailure[];
  /** Matches that passed temporal safety (subset of input matches). */
  readonly safeMatches: readonly HistoricalSimilarityMatch[];
}

// ---------------------------------------------------------------------------
// Safety service
// ---------------------------------------------------------------------------

@Injectable()
export class IntegrationSafetyService {

  /**
   * Checks temporal safety of the 006I historical evidence.
   *
   * @param evidence      The 006I historical evidence to check.
   * @param requestedAt   Current integration request timestamp.
   * @param currentObservationId  If set, matching historical records are excluded.
   */
  check(
    evidence: HistoricalSimilarityEvidence,
    requestedAt: string,
    currentObservationId?: string,
  ): IntegrationSafetyResult {
    const failures: IntegrationFailure[] = [];
    const safeMatches: HistoricalSimilarityMatch[] = [];

    const requestDate = new Date(requestedAt);
    if (Number.isNaN(requestDate.getTime())) {
      failures.push({
        code: 'REQUEST_INVALID',
        message: `requestedAt is not a valid ISO-8601 date: '${requestedAt}'`,
        stage: 'safety',
        recoverable: false,
      });
      return Object.freeze({ safe: false, failures: Object.freeze([...failures]), safeMatches: Object.freeze([]) });
    }

    // 1. Evidence-level timestamp check
    const evidenceDate = new Date(evidence.timestamp);
    if (!Number.isNaN(evidenceDate.getTime()) && evidenceDate >= requestDate) {
      failures.push({
        code: 'FUTURE_EVIDENCE_DETECTED',
        message: `Historical evidence timestamp '${evidence.timestamp}' is not before requestedAt '${requestedAt}'`,
        stage: 'safety',
        recoverable: true,
      });
    }

    // 2. Per-match temporal safety
    for (const match of evidence.matches) {
      // Self-match prevention
      if (currentObservationId && match.observationId === currentObservationId) {
        // Skip silently — self-match is not a pipeline failure
        continue;
      }

      // Future timestamp check
      const matchDate = new Date(match.observedAt);
      if (Number.isNaN(matchDate.getTime())) {
        // Invalid timestamp — skip match, not a pipeline abort
        continue;
      }

      if (matchDate >= requestDate) {
        // Temporal leakage at match level — skip this match only
        continue;
      }

      safeMatches.push(match);
    }

    // 3. Score sanity (belt-and-suspenders — normalizer will also clamp)
    //    Non-finite scores generate a warning failure but don't abort.
    const scoreFields: (keyof HistoricalSimilarityEvidence)[] = [
      'strength', 'confidence', 'reliability', 'dataQuality',
    ];
    for (const field of scoreFields) {
      const v = evidence[field] as number;
      if (!Number.isFinite(v) || v < 0 || v > 1) {
        failures.push({
          code: 'HISTORICAL_EVIDENCE_INVALID',
          message: `evidence.${field} value ${v} is out of [0,1] — will be clamped`,
          stage: 'safety',
          recoverable: true,
        });
      }
    }

    const safe = failures.every((f) => f.recoverable);

    return Object.freeze({
      safe,
      failures: Object.freeze([...failures]),
      safeMatches: Object.freeze([...safeMatches]),
    });
  }
}
