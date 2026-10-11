import {
  MarketDataInterval,
} from '../../../domain/market.types';

import {
  FibonacciZone,
  FibonacciZoneDirection,
} from '../zones/fibonacci-zones.types';

export interface FibonacciMtfInput {
  interval: MarketDataInterval;
  zones: FibonacciZone[];
}

export interface FibonacciMtfEvidence {
  interval: MarketDataInterval;
  zoneId: string;
  centerPrice: number;
  lowerPrice: number;
  upperPrice: number;
  strength: number;
  direction: FibonacciZoneDirection;
  sourceCount: number;
  uniqueSourceTypes: number;
}

export interface FibonacciMtfAlignment {
  id: string;
  lowerPrice: number;
  upperPrice: number;
  centerPrice: number;
  width: number;

  evidence: FibonacciMtfEvidence[];

  timeframeCount: number;
  intervals: MarketDataInterval[];
  totalSourceCount: number;
  averageZoneStrength: number;

  direction: FibonacciZoneDirection;
  alignmentScore: number;
}

export interface FibonacciMtfTimeframeResult {
  interval: MarketDataInterval;
  zoneCount: number;
  strongestZone: FibonacciZone | null;
  nearestZone: FibonacciZone | null;
}

export interface FibonacciMtfResult {
  timeframes: FibonacciMtfTimeframeResult[];
  alignments: FibonacciMtfAlignment[];

  timeframeCount: number;
  alignmentCount: number;

  currentPrice: number | null;

  strongestAlignment: FibonacciMtfAlignment | null;
  nearestAlignment: FibonacciMtfAlignment | null;

  confidence: number;
}

export interface FibonacciMtfOptions {
  clusterTolerancePercentage?: number;
  maximumAlignmentWidthPercentage?: number;
  minimumTimeframeCount?: number;
  minimumAlignmentScore?: number;
}

