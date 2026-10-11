import { Module } from '@nestjs/common';
import { CandlestickService } from '../candlestick/candlestick.service';
import { ChartPatternService } from '../chart-pattern/chart-pattern.service';
import { FibonacciSwingService } from '../fibonacci/swing/fibonacci-swing.service';
import { MarketStructureService } from '../market-structure/market-structure.service';
import { MomentumService } from '../momentum/momentum.service';
import { PriceTrendService } from '../price/price-trend.service';
import { SupportResistanceService } from '../support-resistance/support-resistance.service';
import { VolatilityService } from '../volatility/volatility.service';
import { VolumeService } from '../volume/volume.service';
import { TechnicalIntelligenceService } from './technical-intelligence.service';

@Module({
  providers: [
    PriceTrendService,
    MomentumService,
    VolatilityService,
    VolumeService,
    SupportResistanceService,
    FibonacciSwingService,
    MarketStructureService,
    CandlestickService,
    ChartPatternService,
    TechnicalIntelligenceService,
  ],
  exports: [TechnicalIntelligenceService, FibonacciSwingService],
})
export class TechnicalIntelligenceModule {}
