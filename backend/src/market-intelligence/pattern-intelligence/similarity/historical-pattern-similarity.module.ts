/**
 * ASTRA 006I -- Historical Pattern Similarity Module
 */

import { Module } from '@nestjs/common';

import { PatternMemoryModule } from '../memory/pattern-memory.module';

import { SimilaritySchemaService }             from './similarity.schema';
import { SimilarityQueryBuilder }              from './query/similarity-query.builder';
import { SimilarityCompatibilityService }      from './compatibility/similarity-compatibility.service';
import { HistoricalCandidateRetrieverService } from './retrieval/historical-candidate-retriever.service';
import { VectorSimilarityService }             from './scoring/vector-similarity.service';
import { FeatureSimilarityService }            from './scoring/feature-similarity.service';
import { SemanticSimilarityService }           from './scoring/semantic-similarity.service';
import { SimilarityRankingService }            from './scoring/similarity-ranking.service';
import { HistoricalOutcomeAggregatorService }  from './outcomes/historical-outcome-aggregator.service';
import { HistoricalSimilarityEvidenceService } from './evidence/historical-similarity-evidence.service';
import { SimilaritySafetyService }             from './safety/similarity-safety.service';
import { HistoricalPatternSimilarityService }  from './historical-pattern-similarity.service';

@Module({
  imports: [PatternMemoryModule],
  providers: [
    SimilaritySchemaService,
    SimilarityQueryBuilder,
    SimilarityCompatibilityService,
    HistoricalCandidateRetrieverService,
    VectorSimilarityService,
    FeatureSimilarityService,
    SemanticSimilarityService,
    SimilarityRankingService,
    HistoricalOutcomeAggregatorService,
    HistoricalSimilarityEvidenceService,
    SimilaritySafetyService,
    HistoricalPatternSimilarityService,
  ],
  exports: [HistoricalPatternSimilarityService],
})
export class HistoricalPatternSimilarityModule {}
