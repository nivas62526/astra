export type FibonacciProjectionTargetState =
  | 'PENDING'
  | 'TOUCHED'
  | 'REACHED'
  | 'CROSSED';

export interface FibonacciProjectionPoint {
  label: 'A' | 'B' | 'C';
  price: number;
  timestamp?: string;
}

export interface FibonacciProjectionLevel {
  ratio: number;
  label: string;
  price: number;
  distanceFromPricePercentage: number;
  state: FibonacciProjectionTargetState;
  touched: boolean;
  reached: boolean;
  crossed: boolean;
  relevance: number;
}

export interface FibonacciProjectionResult {
  direction: 'BULLISH' | 'BEARISH';
  pointA: FibonacciProjectionPoint;
  pointB: FibonacciProjectionPoint;
  pointC: FibonacciProjectionPoint;
  abRange: number;
  currentPrice: number | null;
  levels: FibonacciProjectionLevel[];
  nearestTarget: FibonacciProjectionLevel | null;
  reachedTargets: FibonacciProjectionLevel[];
  confidence: number;
}
