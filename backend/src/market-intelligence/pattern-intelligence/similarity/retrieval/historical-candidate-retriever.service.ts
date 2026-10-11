/**
 * ASTRA 006I-E -- Historical Candidate Retriever
 *
 * Two-stage retrieval:
 *   Stage 1 (FAST)   : Qdrant ANN search returns top-K candidates by cosine score.
 *   Stage 2 (PRECISE): Compatibility filtering + full record fetch from repository.
 *
 * Never creates a new Qdrant client. Uses the shared QdrantService only.
 */

import { Injectable } from '@nestjs/common';

import {
  QdrantService,
  QdrantSearchFilter,
} from '../../../../common/qdrant/qdrant.service';

import {
  PatternMemoryRepository,
} from '../../memory/pattern-memory.repository';

import {
  PATTERN_MEMORY_QDRANT_COLLECTION,
  HistoricalPatternMemoryRecord,
} from '../../memory/pattern-memory.types';

import {
  HistoricalSimilarityQuery,
} from '../similarity.types';

import {
  SimilarityCompatibilityService,
  QdrantSearchResult,
  QdrantMemoryPayload,
} from '../compatibility/similarity-compatibility.service';

// ---------------------------------------------------------------------------
// Retrieval result
// ---------------------------------------------------------------------------

export interface CandidateRetrievalResult {
  readonly candidates: HistoricalPatternMemoryRecord[];
  /** Raw Qdrant cosine score per observationId (from ANN phase). */
  readonly qdrantScore: ReadonlyMap<string, number>;
  readonly totalRetrieved: number;
  readonly totalCompatible: number;
  readonly searchLatencyMs: number;
}

// ---------------------------------------------------------------------------
// Retriever service
// ---------------------------------------------------------------------------

@Injectable()
export class HistoricalCandidateRetrieverService {
  constructor(
    private readonly qdrant: QdrantService,
    private readonly repository: PatternMemoryRepository,
    private readonly compatibility: SimilarityCompatibilityService,
  ) {}

  async retrieve(
    query: HistoricalSimilarityQuery,
  ): Promise<CandidateRetrievalResult> {
    const t0 = Date.now();

    // 1. Build optional Qdrant filter for timeframe (most selective field)
    const filter = this.buildQdrantFilter(query);

    // 2. ANN search -- fast retrieval of raw candidates
    const rawPoints = await this.qdrant.searchPoints(
      PATTERN_MEMORY_QDRANT_COLLECTION,
      query.snapshot.featureVector.values,
      query.candidateLimit,
      filter,
    );

    const searchLatencyMs = Date.now() - t0;

    // 3. Map raw Qdrant points to typed results
    const searchResults: QdrantSearchResult[] = rawPoints.map((p) => ({
      id: p.id,
      score: p.score,
      payload: p.payload as unknown as QdrantMemoryPayload,
    }));

    // 4. Apply compatibility gate
    const { compatible, totalRetrieved, totalCompatible } =
      this.compatibility.filterCompatible(searchResults, query);

    if (compatible.length === 0) {
      return {
        candidates: [],
        qdrantScore: new Map(),
        totalRetrieved,
        totalCompatible: 0,
        searchLatencyMs,
      };
    }

    // 5. Fetch full records from repository for compatible candidates
    //    A single failed lookup skips that candidate without aborting the pipeline.
    const qdrantScoreMap = new Map<string, number>();
    const records: HistoricalPatternMemoryRecord[] = [];

    for (const result of compatible) {
      const payload = result.payload as QdrantMemoryPayload;
      const observationId = payload.observationId;

      if (!observationId) continue;

      try {
        const record = await this.repository.findByObservationId(observationId);
        if (record && record.vectorIndex.status === 'INDEXED') {
          records.push(record);
          qdrantScoreMap.set(observationId, result.score);
        }
      } catch {
        // Repository lookup failure for one candidate is non-fatal.
        // The candidate is skipped; the pipeline continues.
      }
    }

    return {
      candidates: records,
      qdrantScore: qdrantScoreMap,
      totalRetrieved,
      totalCompatible,
      searchLatencyMs,
    };
  }

  private buildQdrantFilter(
    query: HistoricalSimilarityQuery,
  ): QdrantSearchFilter | undefined {
    const must: { key: string; match: { value: string | number | boolean } }[] = [];

    const timeframe = query.filters.timeframe ?? query.snapshot.identity.timeframe;
    if (timeframe) {
      must.push({ key: 'timeframe', match: { value: timeframe } });
    }

    if (query.filters.symbol) {
      must.push({ key: 'symbol', match: { value: query.filters.symbol.trim().toUpperCase() } });
    }

    if (query.filters.requireValidQuality !== false) {
      must.push({ key: 'qualityValid', match: { value: true } });
    }

    return must.length > 0 ? { must } : undefined;
  }
}
