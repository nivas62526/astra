import { Module } from '@nestjs/common';
import { SectorIntelligenceService } from './sector-intelligence.service';

@Module({
  providers: [SectorIntelligenceService],
  exports: [SectorIntelligenceService],
})
export class SectorIntelligenceModule {}
