import { Module } from '@nestjs/common';
import { FundamentalIntelligenceService } from './fundamental-intelligence.service';

@Module({
  providers: [FundamentalIntelligenceService],
  exports: [FundamentalIntelligenceService],
})
export class FundamentalIntelligenceModule {}
