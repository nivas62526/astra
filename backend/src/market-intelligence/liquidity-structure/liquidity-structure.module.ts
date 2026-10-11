import { Module } from '@nestjs/common';

import { TechnicalIntelligenceModule } from '../technical/orchestration/technical-intelligence.module';
import { BreakoutSweepService } from './algorithms/breakout-sweep.service';
import { LiquidityZoneService } from './algorithms/liquidity-zone.service';
import { StructureEventService } from './algorithms/structure-event.service';
import { SwingStructureService } from './algorithms/swing-structure.service';
import { LiquidityStructureService } from './liquidity-structure.service';

@Module({
  imports: [TechnicalIntelligenceModule],
  providers: [
    SwingStructureService,
    StructureEventService,
    LiquidityZoneService,
    BreakoutSweepService,
    LiquidityStructureService,
  ],
  exports: [LiquidityStructureService],
})
export class LiquidityStructureModule {}
