import { MarketSnapshot } from '../../domain/market.types';

export type ChartPattern =
  | 'DOUBLE_TOP'
  | 'DOUBLE_BOTTOM'
  | 'HEAD_AND_SHOULDERS'
  | 'INVERSE_HEAD_AND_SHOULDERS'
  | 'ASCENDING_TRIANGLE'
  | 'DESCENDING_TRIANGLE'
  | 'SYMMETRICAL_TRIANGLE';

export type ChartPatternDirection =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL';

export type ChartPatternStatus =
  | 'FORMING'
  | 'CONFIRMED'
  | 'INVALID'
  | 'INSUFFICIENT_DATA';

export type ChartPatternStrength =
  | 'STRONG'
  | 'MODERATE'
  | 'WEAK';

export interface ChartPatternDetection {
  pattern: ChartPattern;
  direction: ChartPatternDirection;
  status: ChartPatternStatus;
  strength: ChartPatternStrength;
  confidence: number;
  timestamp: string;
  evidence: string[];
  keyLevels: {
    support: number | null;
    resistance: number | null;
    neckline: number | null;
  };
}

export interface ChartPatternIntelligenceResult {
  interval: MarketSnapshot['interval'];
  timestamp: string | null;
  patterns: ChartPatternDetection[];
  strongestPattern: ChartPatternDetection | null;
  direction: ChartPatternDirection;
  strength: ChartPatternStrength;
  confidence: number;
  candleCount: number;
  status: 'ANALYZED' | 'INSUFFICIENT_DATA' | 'INVALID_DATA';
}
