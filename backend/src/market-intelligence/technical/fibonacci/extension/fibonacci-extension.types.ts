export type FibonacciExtensionTargetState =
  | 'PENDING'
  | 'TOUCHED'
  | 'REACHED'
  | 'CROSSED';

export interface FibonacciExtensionLevel {
  ratio: number;
  label: string;
  price: number;
  distanceFromPricePercentage: number;
  state: FibonacciExtensionTargetState;
  touched: boolean;
  reached: boolean;
  crossed: boolean;
  relevance: number;
}

export interface FibonacciExtensionResult {
  direction: 'BULLISH' | 'BEARISH';
  swingLow: number;
  swingHigh: number;
  range: number;
  currentPrice: number | null;
  levels: FibonacciExtensionLevel[];
  nearestTarget: FibonacciExtensionLevel | null;
  reachedTargets: FibonacciExtensionLevel[];
  confidence: number;
}
