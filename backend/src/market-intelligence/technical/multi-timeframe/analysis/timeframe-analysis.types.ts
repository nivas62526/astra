import {
  MarketDataInterval,
} from '../../../domain/market.types';

export type TimeframeTrend =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL';

export interface TimeframeAnalysis {
  interval: MarketDataInterval;
  trend: TimeframeTrend;
  confidence: number;
  dataQualityScore: number;
  latestTimestamp: string;
  evidenceCount: number;
}

export interface MultiTimeframeAnalysisInput {
  interval: MarketDataInterval;
  trend: TimeframeTrend;
  confidence: number;
  dataQualityScore: number;
  latestTimestamp: string;
  evidenceCount: number;
}
