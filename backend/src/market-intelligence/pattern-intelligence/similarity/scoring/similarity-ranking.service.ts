/**
 * ASTRA 006I-G -- Similarity Ranking Service
 *
 * Deterministic multi-key sort, deduplication, and top-N selection.
 *
 * Sort order (frozen in contract):
 *   PRIMARY:    finalSimilarity          DESC
 *   SECONDARY:  historical quality.score DESC
 *   TERTIARY:   observation timestamp    DESC  (more recent first on tie)
 *   QUATERNARY: observationId            ASC   (lexicographic - ensures determinism)
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalSimilarityMatch,
  SimilarityScoreBreakdown,
} from '../similarity.types';

import {
  HistoricalPatternMemoryRecord,
} from '../../memory/pattern-memory.types';

// ---------------------------------------------------------------------------
// Scored candidate (internal)
// ---------------------------------------------------------------------------

export interface ScoredCandidate {
  readonly record: HistoricalPatternMemoryRecord;
  readonly breakdown: SimilarityScoreBreakdown;
}

// ---------------------------------------------------------------------------
// Ranking service
// ---------------------------------------------------------------------------

@Injectable()
export class SimilarityRankingService {

  /**
   * Ranks candidates, deduplicates, filters below threshold, and returns
   * the top finalLimit matches as frozen HistoricalSimilarityMatch objects.
   */
  rank(
    scored: ScoredCandidate[],
    minimumSimilarity: number,
    finalLimit: number,
  ): readonly HistoricalSimilarityMatch[] {
    // 1. Filter below minimum threshold
    const eligible = scored.filter(
      (c) => c.breakdown.finalSimilarity >= minimumSimilarity,
    );

    // 2. Deduplicate by observationId (keep first occurrence in sorted order)
    //    Sort first so the best-ranked duplicate is kept.
    const sorted = [...eligible].sort((a, b) =>
      this.compareDescending(a, b),
    );

    const seen = new Set<string>();
    const deduped: ScoredCandidate[] = [];

    for (const candidate of sorted) {
      const id = candidate.record.observationId;
      if (!seen.has(id)) {
        seen.add(id);
        deduped.push(candidate);
      }
    }

    // 3. Take top N
    const topN = deduped.slice(0, finalLimit);

    // 4. Build immutable HistoricalSimilarityMatch objects
    return Object.freeze(
      topN.map((candidate, index) =>
        Object.freeze<HistoricalSimilarityMatch>({
          observationId:  candidate.record.observationId,
          observationKey: candidate.record.observationKey,
          identityHash:   candidate.record.identityHash,
          rank:           index + 1,
          score:          Object.freeze({ ...candidate.breakdown }),
          observation:    candidate.record.observation,
          storedAt:       candidate.record.storedAt,
          observedAt:     candidate.record.observation.identity.timestamp,
        }),
      ),
    );
  }

  /**
   * Deterministic comparator (descending = higher score first).
   *
   * Key order:
   *   1. finalSimilarity DESC
   *   2. quality.score DESC
   *   3. observation timestamp DESC (more recent first)
   *   4. observationId ASC (lexicographic tiebreaker)
   */
  private compareDescending(
    a: ScoredCandidate,
    b: ScoredCandidate,
  ): number {
    // 1. finalSimilarity
    const simDiff = b.breakdown.finalSimilarity - a.breakdown.finalSimilarity;
    if (simDiff !== 0) return simDiff;

    // 2. quality score
    const qualDiff =
      b.record.observation.quality.score - a.record.observation.quality.score;
    if (qualDiff !== 0) return qualDiff;

    // 3. observation timestamp (more recent = larger = comes first)
    const tsA = new Date(a.record.observation.identity.timestamp).getTime();
    const tsB = new Date(b.record.observation.identity.timestamp).getTime();
    const tsDiff = tsB - tsA;
    if (tsDiff !== 0) return tsDiff;

    // 4. observationId lexicographic ASC (deterministic final tiebreaker)
    return a.record.observationId.localeCompare(b.record.observationId);
  }
}
