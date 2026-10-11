import { Module } from '@nestjs/common';

import { ScenarioIntelligenceService } from './scenario-intelligence.service';

@Module({
  providers: [ScenarioIntelligenceService],
  exports: [ScenarioIntelligenceService],
})
export class ScenarioIntelligenceModule {}
