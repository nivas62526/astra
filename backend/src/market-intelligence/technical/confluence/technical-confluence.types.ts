import { PriceTrendFeatures } from '../price/price-trend.types';
import { MomentumFeatures } from '../momentum/momentum.types';
import { VolatilityFeatures } from '../volatility/volatility.types';
import { VolumeFeatures } from '../volume/volume.types';
import { SupportResistanceFeatures } from '../support-resistance/support-resistance.types';
import { FibonacciIntelligenceResult } from '../fibonacci/intelligence/fibonacci-intelligence.types';
import { CandlestickIntelligenceResult } from '../candlestick/candlestick.types';
import { ChartPatternIntelligenceResult } from '../chart-pattern/chart-pattern.types';
import { MarketStructureResult } from '../market-structure/market-structure.types';
import { MultiTimeframeResult } from '../multi-timeframe/multi-timeframe.types';

export type TechnicalConfluenceDirection = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export type TechnicalConfluenceSource =
  | 'PRICE_TREND'
  | 'MOMENTUM'
  | 'VOLATILITY'
  | 'VOLUME'
  | 'SUPPORT_RESISTANCE'
  | 'FIBONACCI'
  | 'CANDLESTICK'
  | 'CHART_PATTERN'
  | 'MARKET_STRUCTURE'
  | 'MULTI_TIMEFRAME';

export type TechnicalConfluenceStrength = 'WEAK' | 'MODERATE' | 'STRONG';

export interface TechnicalConfluenceSignal {
  source: TechnicalConfluenceSource;
  direction: TechnicalConfluenceDirection;
  strength: number;
  confidence: number;
  weight: number;
  contribution: number;
  evidence: string[];
}

export interface TechnicalConfluenceConflict {
  bullishSources: TechnicalConfluenceSource[];
  bearishSources: TechnicalConfluenceSource[];
  severity: number;
  description: string;
}

export interface TechnicalConfluenceInput {
  priceTrend: PriceTrendFeatures;
  momentum: MomentumFeatures;
  volatility: VolatilityFeatures;
  volume: VolumeFeatures;
  supportResistance: SupportResistanceFeatures;
  fibonacci: FibonacciIntelligenceResult;
  candlestick: CandlestickIntelligenceResult;
  chartPattern: ChartPatternIntelligenceResult;
  marketStructure: MarketStructureResult;
  multiTimeframe: MultiTimeframeResult;
  currentPrice: number | null;
}

export interface TechnicalConfluenceResult {
  currentPrice: number | null;
  dominantDirection: TechnicalConfluenceDirection;
  strength: TechnicalConfluenceStrength;
  score: number;
  agreementScore: number;
  confidence: number;
  bullishSources: TechnicalConfluenceSource[];
  bearishSources: TechnicalConfluenceSource[];
  neutralSources: TechnicalConfluenceSource[];
  signals: TechnicalConfluenceSignal[];
  conflicts: TechnicalConfluenceConflict[];
  evidence: string[];
  status: 'ANALYZED' | 'INSUFFICIENT_DATA';
}
