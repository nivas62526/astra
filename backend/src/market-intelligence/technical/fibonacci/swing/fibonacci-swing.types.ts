import {
  MarketSnapshot,
} from '../../../domain/market.types';

export type FibonacciSwingType =
  | 'SWING_HIGH'
  | 'SWING_LOW';

export interface FibonacciSwingPoint {
  index: number;
  timestamp: string;
  price: number;
  type: FibonacciSwingType;
  strength: number;
  leftBars: number;
  rightBars: number;
  confirmed: boolean;
}

export interface FibonacciSwingPair {
  low: FibonacciSwingPoint;
  high: FibonacciSwingPoint;
  direction: 'BULLISH' | 'BEARISH';
  range: number;
  rangePercentage: number;
  strength: number;
}

export interface FibonacciSwingAnalysis {
  swingHighs: FibonacciSwingPoint[];
  swingLows: FibonacciSwingPoint[];
  primaryPair: FibonacciSwingPair | null;
  currentPrice: number | null;
  confidence: number;
}
