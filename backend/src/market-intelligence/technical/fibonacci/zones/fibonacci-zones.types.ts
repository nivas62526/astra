export type FibonacciZoneSourceType =
  | 'RETRACEMENT'
  | 'EXTENSION'
  | 'PROJECTION';

export type FibonacciZoneDirection =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL';

export type FibonacciZoneInteraction =
  | 'BELOW'
  | 'APPROACHING'
  | 'INSIDE'
  | 'ABOVE';

export interface FibonacciZoneLevelInput {
  sourceType: FibonacciZoneSourceType;
  ratio: number;
  label: string;
  price: number;
  relevance?: number;
  direction?: FibonacciZoneDirection;
}

export interface FibonacciZoneSource {
  sourceType: FibonacciZoneSourceType;
  ratio: number;
  label: string;
  price: number;
  relevance: number;
  direction: FibonacciZoneDirection;
}

export interface FibonacciZone {
  id: string;

  lowerPrice: number;
  upperPrice: number;
  centerPrice: number;
  width: number;

  sources: FibonacciZoneSource[];

  sourceCount: number;
  uniqueSourceTypes: number;

  strength: number;

  direction: FibonacciZoneDirection;

  interaction: FibonacciZoneInteraction;

  distanceFromPricePercentage: number;
}

export interface FibonacciZoneResult {
  zones: FibonacciZone[];

  levelCount: number;
  zoneCount: number;

  currentPrice: number | null;

  nearestZone: FibonacciZone | null;

  confidence: number;
}
