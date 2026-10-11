export interface FibonacciRetracementLevel {
  ratio: number;
  label: string;
  price: number;
  distanceFromPricePercentage: number;
  touched: boolean;
  crossed: boolean;
  broken: boolean;
  relevance: number;
}

export interface FibonacciGoldenZone {
  lowerRatio: number;
  upperRatio: number;
  lowerPrice: number;
  upperPrice: number;
  centerPrice: number;
}

export interface FibonacciRetracementResult {
  direction: 'BULLISH' | 'BEARISH';
  swingLow: number;
  swingHigh: number;
  currentPrice: number | null;
  levels: FibonacciRetracementLevel[];
  goldenZone: FibonacciGoldenZone;
  nearestLevel: FibonacciRetracementLevel | null;
  confidence: number;
}
