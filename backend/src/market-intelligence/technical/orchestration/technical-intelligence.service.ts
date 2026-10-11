import { Injectable } from '@nestjs/common';
import { MarketSnapshot } from '../../domain/market.types';
import { CandlestickService } from '../candlestick/candlestick.service';
import { ChartPatternService } from '../chart-pattern/chart-pattern.service';
import { MarketStructureService } from '../market-structure/market-structure.service';
import { MomentumService } from '../momentum/momentum.service';
import { PriceTrendService } from '../price/price-trend.service';
import { SupportResistanceService } from '../support-resistance/support-resistance.service';
import { VolatilityService } from '../volatility/volatility.service';
import { VolumeService } from '../volume/volume.service';
import { TechnicalIntelligenceResult } from './technical-intelligence.types';

@Injectable()
export class TechnicalIntelligenceService {
  constructor(
    private readonly priceTrendService: PriceTrendService,
    private readonly momentumService: MomentumService,
    private readonly volatilityService: VolatilityService,
    private readonly volumeService: VolumeService,
    private readonly supportResistanceService: SupportResistanceService,
    private readonly marketStructureService: MarketStructureService,
    private readonly candlestickService: CandlestickService,
    private readonly chartPatternService: ChartPatternService,
  ) {}

  analyze(snapshot: MarketSnapshot): TechnicalIntelligenceResult {
    const candleCount = snapshot.candles?.length ?? 0;

    return {
      version: 'TECHNICAL-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      instrument: snapshot.instrument,
      interval: snapshot.interval,
      candleCount,
      priceTrend: this.priceTrendService.calculate(snapshot),
      momentum: this.momentumService.calculate(snapshot),
      volatility: this.volatilityService.calculate(snapshot),
      volume: this.volumeService.calculate(snapshot),
      supportResistance: this.supportResistanceService.calculate(snapshot),
      marketStructure: this.marketStructureService.analyze(snapshot),
      candlesticks: this.candlestickService.analyze(snapshot),
      chartPatterns: this.chartPatternService.analyze(snapshot),
    };
  }
}
