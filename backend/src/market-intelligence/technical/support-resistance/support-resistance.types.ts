import {
  MarketDataInterval,
} from '../../domain/market.types';

export type SupportResistanceType =
  | 'SUPPORT'
  | 'RESISTANCE';

export type SupportResistanceSource =
  | 'SWING'
  | 'PIVOT';

export type BreakoutDirection =
  | 'BREAKOUT'
  | 'BREAKDOWN'
  | 'NONE';

export interface SupportResistanceLevel {
  type: SupportResistanceType;
  price: number;
  strength: number;
  touches: number;
  source: SupportResistanceSource;
  distanceFromPricePercentage: number;
  broken: boolean;
}

export interface SupportResistanceZone {
  type: SupportResistanceType;
  lower: number;
  upper: number;
  center: number;
  strength: number;
  touches: number;
}

export interface PivotLevels {
  pivot: number;
  resistance1: number;
  resistance2: number;
  resistance3: number;
  support1: number;
  support2: number;
  support3: number;
}

export interface BreakoutEvidence {
  direction: BreakoutDirection;
  level: number | null;
  percentageBeyondLevel: number;
  confirmed: boolean;
}

export interface SupportResistanceFeatures {
  interval: MarketDataInterval;
  currentPrice: number | null;

  levels: SupportResistanceLevel[];

  supportLevels: SupportResistanceLevel[];
  resistanceLevels: SupportResistanceLevel[];

  zones: SupportResistanceZone[];

  pivots: PivotLevels | null;

  breakout: BreakoutEvidence;

  strongestSupport: SupportResistanceLevel | null;
  strongestResistance: SupportResistanceLevel | null;

  confidence: number;
}
