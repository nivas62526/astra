/**
 * ASTRA 006I-K -- Historical Pattern Similarity Service (Orchestrator)
 *
 * Executes the full 006I similarity pipeline:
 *
 *   1. Schema validation (006I-B)
 *   2. Safety check on query snapshot (006I-I)
 *   3. Query preparation (006I-C)
 *   4. Qdrant search + compatibility filtering (006I-D + 006I-E)
 *   5. Per-candidate safety check (006I-I)
 *   6. Exact similarity scoring (006I-F)
 *   7. Ranking + deduplication (006I-G)
 *   8. Outcome aggregation (006I-H)
 *   9. Evidence construction (006I-J)
 *
 * Failure isolation:
 *   - Stages 1-3 failure -> status=REJECTED, evidence=null
 *   - Stage 4 failure    -> status=UNAVAILABLE, evidence=null
 *   - Empty after filter -> status=NO_HISTORY, evidence=null
 *   - Stages 5-9 failure -> status=UNAVAILABLE, evidence=null
 *
 * UNAVAILABLE != NO_HISTORY != NEUTRAL.
 * Infrastructure failure must NEVER become market direction.
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalSimilarityQuery,
  HistoricalSimilarityResult,
  HistoricalSimilarityEvidence,
  SimilarityFailure,
  SimilarityLatency,
  SimilarityScoreBreakdown,
  SIMILARITY_RESULT_VERSION,
} from './similarity.types';

import { SimilaritySchemaService }        from './similarity.schema';
import { SimilarityQueryBuilder }          from './query/similarity-query.builder';
import { HistoricalCandidateRetrieverService } from './retrieval/historical-candidate-retriever.service';
import { SimilaritySafetyService }         from './safety/similarity-safety.service';
import { VectorSimilarityService }         from './scoring/vector-similarity.service';
import { FeatureSimilarityService }        from './scoring/feature-similarity.service';
import { SemanticSimilarityService }       from './scoring/semantic-similarity.service';
import { SimilarityRankingService, ScoredCandidate } from './scoring/similarity-ranking.service';
import { HistoricalOutcomeAggregatorService } from './outcomes/historical-outcome-aggregator.service';
import { HistoricalSimilarityEvidenceService } from './evidence/historical-similarity-evidence.service';

import { HistoricalPatternMemoryRecord } from '../memory/pattern-memory.types';
import { PatternObservation }            from '../features/pattern-feature.types';

// Weighted composite constants (frozen in spec)
const W_VECTOR       = 0.45;
const W_FEATURE      = 0.25;
const W_SEMANTIC     = 0.20;
const W_QUALITY      = 0.05;
const W_AVAILABILITY = 0.05;

@Injectable()
export class HistoricalPatternSimilarityService {
  constructor(
    private readonly schema:      SimilaritySchemaService,
    private readonly builder:     SimilarityQueryBuilder,
    private readonly retriever:   HistoricalCandidateRetrieverService,
    private readonly safety:      SimilaritySafetyService,
    private readonly vector:      VectorSimilarityService,
    private readonly feature:     FeatureSimilarityService,
    private readonly semantic:    SemanticSimilarityService,
    private readonly ranking:     SimilarityRankingService,
    private readonly aggregator:  HistoricalOutcomeAggregatorService,
    private readonly evidence:    HistoricalSimilarityEvidenceService,
  ) {}

  // ---------------------------------------------------------------------------
  // Primary entry point
  // ---------------------------------------------------------------------------

  async findSimilar(
    query: HistoricalSimilarityQuery,
  ): Promise<HistoricalSimilarityResult> {
    const t0 = Date.now();
    const timestamp = new Date().toISOString();
    const similarityId = crypto.randomUUID();
    const failures: SimilarityFailure[] = [];

    // 1. Schema validation
    const tSchema = Date.now();
    const schemaResult = this.schema.validateQuery(query);
    const queryPreparationMs = Date.now() - tSchema;

    if (!schemaResult.valid) {
      failures.push({
        code:        'CURRENT_SNAPSHOT_INVALID',
        message:     schemaResult.violations.join('; '),
        stage:       'schema-validation',
        recoverable: false,
      });
      return this.rejected(similarityId, query.requestId, failures, {
        queryPreparationMs, compatibilityMs: 0, qdrantSearchMs: 0,
        rankingMs: 0, outcomeAggregationMs: 0, evidenceBuildMs: 0,
        totalMs: Date.now() - t0,
      }, timestamp);
    }

    // 2. Query vector safety check (leakage detection)
    const buildResult = this.builder.build(query.snapshot, {
      candidateLimit:      query.candidateLimit,
      finalLimit:          query.finalLimit,
      minimumSimilarity:   query.minimumSimilarity,
      requestId:           query.requestId,
      requestedAt:         query.requestedAt,
      filters:             query.filters,
      excludeObservationId: query.filters.excludeObservationId,
    });

    if (!buildResult.ok) {
      failures.push({
        code:        buildResult.code,
        message:     buildResult.message,
        stage:       'query-builder',
        recoverable: false,
      });
      return this.rejected(similarityId, query.requestId, failures, {
        queryPreparationMs, compatibilityMs: 0, qdrantSearchMs: 0,
        rankingMs: 0, outcomeAggregationMs: 0, evidenceBuildMs: 0,
        totalMs: Date.now() - t0,
      }, timestamp);
    }

    // 3. Qdrant retrieval + compatibility filtering
    const tRetrieval = Date.now();
    let retrievalResult: Awaited<ReturnType<HistoricalCandidateRetrieverService['retrieve']>>;

    try {
      retrievalResult = await this.retriever.retrieve(buildResult.query);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown retrieval error';
      const code = msg.toLowerCase().includes('unavailable') || msg.toLowerCase().includes('connect')
        ? 'QDRANT_UNAVAILABLE' as const
        : 'QDRANT_SEARCH_FAILED' as const;

      failures.push({ code, message: msg, stage: 'candidate-retrieval', recoverable: true });
      return this.unavailable(similarityId, query.requestId, failures, {
        queryPreparationMs, compatibilityMs: 0,
        qdrantSearchMs: Date.now() - tRetrieval,
        rankingMs: 0, outcomeAggregationMs: 0, evidenceBuildMs: 0,
        totalMs: Date.now() - t0,
      }, timestamp);
    }

    const qdrantSearchMs     = retrievalResult.searchLatencyMs;
    const tCompatibility     = Date.now() - tRetrieval - qdrantSearchMs;
    const compatibilityMs    = Math.max(0, tCompatibility);

    // 4. No compatible history
    if (retrievalResult.candidates.length === 0) {
      return this.noHistory(similarityId, query.requestId, {
        queryPreparationMs, compatibilityMs, qdrantSearchMs,
        rankingMs: 0, outcomeAggregationMs: 0, evidenceBuildMs: 0,
        totalMs: Date.now() - t0,
      }, timestamp);
    }

    // 5. Score candidates
    const tRanking = Date.now();
    const scored: ScoredCandidate[] = [];

    for (const record of retrievalResult.candidates) {
      const schemaCheck = this.schema.validateHistoricalRecord(record);
      if (!schemaCheck.valid) continue;  // skip invalid records, not fatal

      const safetyCheck = this.safety.checkRecord(
        record,
        query.requestedAt,
        query.filters.excludeObservationId,
      );
      if (!safetyCheck.passed) continue;  // skip unsafe records

      const breakdown = this.scoreRecord(query.snapshot, record);
      scored.push({ record, breakdown });
    }

    // 6. Rank + deduplicate + top-N
    const matches = this.ranking.rank(
      scored,
      query.minimumSimilarity,
      query.finalLimit,
    );
    const rankingMs = Date.now() - tRanking;

    // 7. No matches after scoring/ranking
    if (matches.length === 0) {
      return this.noHistory(similarityId, query.requestId, {
        queryPreparationMs, compatibilityMs, qdrantSearchMs,
        rankingMs, outcomeAggregationMs: 0, evidenceBuildMs: 0,
        totalMs: Date.now() - t0,
      }, timestamp);
    }

    // 8. Outcome aggregation
    const tOutcome = Date.now();
    const outcomeDistribution = this.aggregator.aggregate(matches);
    const outcomeAggregationMs = Date.now() - tOutcome;

    // 9. Evidence construction
    const tEvidence = Date.now();
    const builtEvidence = this.evidence.build({
      matches,
      outcomeDistribution,
      requestId:            query.requestId,
      queriedAt:            query.requestedAt,
      timeframe:            query.snapshot.identity.timeframe,
      candidatesRetrieved:  retrievalResult.totalRetrieved,
      candidatesCompatible: retrievalResult.totalCompatible,
      searchLatencyMs:      qdrantSearchMs,
      rankingLatencyMs:     rankingMs,
      totalLatencyMs:       Date.now() - t0,
    });
    const evidenceBuildMs = Date.now() - tEvidence;

    const latency: SimilarityLatency = {
      queryPreparationMs,
      compatibilityMs,
      qdrantSearchMs,
      rankingMs,
      outcomeAggregationMs,
      evidenceBuildMs,
      totalMs: Date.now() - t0,
    };

    return Object.freeze<HistoricalSimilarityResult>({
      success:      true,
      status:       'SUCCESS',
      similarityId,
      requestId:    query.requestId,
      evidence:     builtEvidence,
      failures:     Object.freeze([]),
      latency:      Object.freeze(latency),
      timestamp,
    });
  }

  // ---------------------------------------------------------------------------
  // Weighted composite scorer
  // ---------------------------------------------------------------------------

  private scoreRecord(
    current: PatternObservation,
    historical: HistoricalPatternMemoryRecord,
  ): SimilarityScoreBreakdown {
    const hist = historical.observation;

    // Vector similarity
    const { score: vs } = this.vector.compute(
      current.featureVector.values,
      hist.featureVector.values,
    );
    const vectorSimilarity = vs;

    // Feature-level similarity
    const featureSimilarity = this.feature.compute(
      current.featureVector.values,
      current.featureVector.availability,
      hist.featureVector.values,
      hist.featureVector.availability,
    );

    // Semantic similarity
    const semanticSimilarity = this.semantic.compute(
      current.semanticFingerprint,
      hist.semanticFingerprint,
    );

    // Quality adjustment
    const qualityAdjustment = hist.quality.score;

    // Availability penalty: proportion of AVAILABLE features in historical record
    const availableCount = hist.featureVector.availability.filter(
      (a) => a === 'AVAILABLE',
    ).length;
    const availabilityPenalty = availableCount / hist.featureVector.availability.length;

    // Weighted composite
    const rawFinal =
      vectorSimilarity   * W_VECTOR       +
      featureSimilarity  * W_FEATURE      +
      semanticSimilarity * W_SEMANTIC     +
      qualityAdjustment  * W_QUALITY      +
      availabilityPenalty * W_AVAILABILITY;

    const finalSimilarity = Math.max(0, Math.min(1, rawFinal));

    return Object.freeze<SimilarityScoreBreakdown>({
      vectorSimilarity,
      featureSimilarity,
      semanticSimilarity,
      qualityAdjustment,
      availabilityPenalty,
      finalSimilarity,
    });
  }

  // ---------------------------------------------------------------------------
  // Failure result factories
  // ---------------------------------------------------------------------------

  private rejected(
    similarityId: string,
    requestId: string,
    failures: SimilarityFailure[],
    latency: SimilarityLatency,
    timestamp: string,
  ): HistoricalSimilarityResult {
    return Object.freeze({
      success: false, status: 'REJECTED' as const,
      similarityId, requestId, evidence: null,
      failures: Object.freeze([...failures]),
      latency:  Object.freeze(latency),
      timestamp,
    });
  }

  private unavailable(
    similarityId: string,
    requestId: string,
    failures: SimilarityFailure[],
    latency: SimilarityLatency,
    timestamp: string,
  ): HistoricalSimilarityResult {
    return Object.freeze({
      success: false, status: 'UNAVAILABLE' as const,
      similarityId, requestId, evidence: null,
      failures: Object.freeze([...failures]),
      latency:  Object.freeze(latency),
      timestamp,
    });
  }

  private noHistory(
    similarityId: string,
    requestId: string,
    latency: SimilarityLatency,
    timestamp: string,
  ): HistoricalSimilarityResult {
    return Object.freeze({
      success: false, status: 'NO_HISTORY' as const,
      similarityId, requestId, evidence: null,
      failures: Object.freeze([]),
      latency:  Object.freeze(latency),
      timestamp,
    });
  }
}
