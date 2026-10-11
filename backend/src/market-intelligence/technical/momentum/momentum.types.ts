export type MomentumZone =
  | 'OVERSOLD'
  | 'NEUTRAL'
  | 'OVERBOUGHT';

export type MomentumDirection =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL';

export interface RsiFeatures {
  period: number;
  value: number | null;
  zone: MomentumZone | null;
  direction: MomentumDirection | null;
}

export interface StochasticFeatures {
  kPeriod: number;
  dPeriod: number;
  k: number | null;
  d: number | null;
  zone: MomentumZone | null;
}

export interface WilliamsRFeatures {
  period: number;
  value: number | null;
  zone: MomentumZone | null;
}

export interface RocFeatures {
  period: number;
  value: number | null;
  direction: MomentumDirection | null;
}

export interface CciFeatures {
  period: number;
  value: number | null;
  zone: MomentumZone | null;
}

export interface MomentumValueFeatures {
  period: number;
  value: number | null;
  direction: MomentumDirection | null;
}

export interface MomentumFeatures {
  rsi: RsiFeatures;
  stochastic: StochasticFeatures;
  williamsR: WilliamsRFeatures;
  roc: RocFeatures;
  cci: CciFeatures;
  momentum: MomentumValueFeatures;
}
