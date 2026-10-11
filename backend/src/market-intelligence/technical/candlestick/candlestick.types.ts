import { MarketCandle, MarketDataInterval, MarketSnapshot } from '../../domain/market.types';

export type CandleDirection = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export type CandlestickPattern =
  | 'DOJI'
  | 'HAMMER'
  | 'INVERTED_HAMMER'
  | 'SHOOTING_STAR'
  | 'HANGING_MAN'
  | 'MARUBOZU'
  | 'BULLISH_ENGULFING'
  | 'BEARISH_ENGULFING'
  | 'BULLISH_HARAMI'
  | 'BEARISH_HARAMI'
  | 'PIERCING'
  | 'DARK_CLOUD_COVER'
  | 'MORNING_STAR'
  | 'EVENING_STAR'
  | 'THREE_WHITE_SOLDIERS'
  | 'THREE_BLACK_CROWS';

export type CandlestickStrength = 'WEAK' | 'MODERATE' | 'STRONG';

export type CandlestickRelevance =
  | 'REVERSAL'
  | 'CONTINUATION'
  | 'INDECISION'
  | 'NEUTRAL';

export interface CandleAnatomy {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  range: number;
  body: number;
  bodyPercent: number;
  upperWick: number;
  lowerWick: number;
  direction: CandleDirection;
}

export interface CandlestickPatternDetection {
  pattern: CandlestickPattern;
  direction: CandleDirection;
  strength: CandlestickStrength;
  relevance: CandlestickRelevance;
  timestamp: string;
  evidence: string[];
  confidence: number;
}

export interface CandlestickIntelligenceResult {
  interval: MarketDataInterval;
  timestamp: string | null;
  anatomy: CandleAnatomy | null;
  patterns: CandlestickPatternDetection[];
  strongestPattern: CandlestickPatternDetection | null;
  direction: CandleDirection;
  strength: CandlestickStrength;
  relevance: CandlestickRelevance;
  evidence: string[];
  confidence: number;
  candleCount: number;
  status: 'ANALYZED' | 'INSUFFICIENT_DATA' | 'INVALID_DATA';
}

export interface CandlestickAnalysisInput {
  snapshot: MarketSnapshot;
  candleIndex?: number;
}

export type CandlestickCandle = MarketCandle;

