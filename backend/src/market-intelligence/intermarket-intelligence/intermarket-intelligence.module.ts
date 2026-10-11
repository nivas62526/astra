import { Module } from '@nestjs/common';
import { IntermarketIntelligenceService } from './intermarket-intelligence.service';

@Module({
  providers: [IntermarketIntelligenceService],
  exports: [IntermarketIntelligenceService],
})
export class IntermarketIntelligenceModule {}
