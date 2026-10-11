export interface PriceReturnFeatures {
  absoluteChange: number;
  percentageChange: number;
  logReturn: number;
}

export interface TrendFeatures {
  sma: Record<number, number | null>;
  ema: Record<number, number | null>;
  wma: Record<number, number | null>;
  vwap: number | null;
}

export interface PriceTrendFeatures {
  returns: PriceReturnFeatures;
  trend: TrendFeatures;
}
