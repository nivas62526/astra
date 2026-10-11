import { Module } from '@nestjs/common';
import { HistoricalPatternSimilarityModule } from '../pattern-intelligence/similarity/historical-pattern-similarity.module';
import { HistoricalSimilarityIntelligenceService } from './historical-similarity.service';

@Module({
  imports: [HistoricalPatternSimilarityModule],
  providers: [HistoricalSimilarityIntelligenceService],
  exports: [HistoricalSimilarityIntelligenceService],
})
export class HistoricalSimilarityIntelligenceModule {}
