import { Module } from '@nestjs/common';

import { RiskIntelligenceService } from './risk-intelligence.service';

@Module({
  providers: [RiskIntelligenceService],
  exports: [RiskIntelligenceService],
})
export class RiskIntelligenceModule {}
