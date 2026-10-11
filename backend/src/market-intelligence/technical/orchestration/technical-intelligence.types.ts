import { MarketSnapshot } from '../../domain/market.types';
import { CandlestickService } from '../candlestick/candlestick.service';
import { ChartPatternService } from '../chart-pattern/chart-pattern.service';
import { MarketStructureService } from '../market-structure/market-structure.service';
import { MomentumService } from '../momentum/momentum.service';
import { PriceTrendService } from '../price/price-trend.service';
import { SupportResistanceService } from '../support-resistance/support-resistance.service';
import { VolatilityService } from '../volatility/volatility.service';
import { VolumeService } from '../volume/volume.service';

export interface TechnicalIntelligenceResult {
  version: 'TECHNICAL-INTELLIGENCE-1.0';
  analyzedAt: string;
  instrument: MarketSnapshot['instrument'];
  interval: MarketSnapshot['interval'];
  candleCount: number;
  priceTrend: ReturnType<PriceTrendService['calculate']>;
  momentum: ReturnType<MomentumService['calculate']>;
  volatility: ReturnType<VolatilityService['calculate']>;
  volume: ReturnType<VolumeService['calculate']>;
  supportResistance: ReturnType<SupportResistanceService['calculate']>;
  marketStructure: ReturnType<MarketStructureService['analyze']>;
  candlesticks: ReturnType<CandlestickService['analyze']>;
  chartPatterns: ReturnType<ChartPatternService['analyze']>;
}
