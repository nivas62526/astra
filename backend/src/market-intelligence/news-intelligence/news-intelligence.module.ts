import { Module } from '@nestjs/common';
import { NewsIntelligenceService } from './news-intelligence.service';

@Module({
  providers: [NewsIntelligenceService],
  exports: [NewsIntelligenceService],
})
export class NewsIntelligenceModule {}
