import {
  FibonacciZoneDirection,
  FibonacciZoneInteraction,
  FibonacciZone,
} from '../zones/fibonacci-zones.types';

export interface FibonacciConfluenceSource {
  sourceType: 'RETRACEMENT' | 'EXTENSION' | 'PROJECTION';
  ratio: number;
  label: string;
  price: number;
  relevance: number;
  direction: FibonacciZoneDirection;
}

export interface FibonacciConfluence {
  id: string;
  lowerPrice: number;
  upperPrice: number;
  centerPrice: number;
  width: number;

  sources: FibonacciConfluenceSource[];

  sourceCount: number;
  uniqueSourceTypes: number;
  uniqueRatios: number;

  direction: FibonacciZoneDirection;
  interaction: FibonacciZoneInteraction;
  distanceFromPricePercentage: number;

  strength: number;
}

export interface FibonacciConfluenceResult {
  confluences: FibonacciConfluence[];

  zoneCount: number;
  confluenceCount: number;

  currentPrice: number | null;

  strongestConfluence: FibonacciConfluence | null;
  nearestConfluence: FibonacciConfluence | null;

  confidence: number;
}

export interface FibonacciConfluenceOptions {
  minimumSourceCount?: number;
  minimumUniqueSourceTypes?: number;
  minimumStrength?: number;
}

export type FibonacciConfluenceZoneInput = FibonacciZone;
