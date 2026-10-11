export type VolatilityZone =
  | 'LOW'
  | 'NORMAL'
  | 'HIGH';

export interface AtrFeatures {
  period: number;
  value: number | null;
  trueRange: number | null;
}

export interface BollingerFeatures {
  period: number;
  standardDeviations: number;
  middle: number | null;
  upper: number | null;
  lower: number | null;
  percentB: number | null;
  bandwidth: number | null;
}

export interface HistoricalVolatilityFeatures {
  period: number;
  value: number | null;
  annualized: boolean;
}

export interface VolatilityFeatures {
  zone: VolatilityZone | null;
  atr: AtrFeatures;
  bollinger: BollingerFeatures;
  historical: HistoricalVolatilityFeatures;
}
