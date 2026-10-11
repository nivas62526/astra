import { MarketDataInterval } from '../../../domain/market.types';

export type TimeframeCategory =
  | 'MICRO'
  | 'INTRADAY'
  | 'SWING'
  | 'POSITION';

export interface TimeframeDefinition {
  interval: MarketDataInterval;
  rank: number;
  durationMinutes: number;
  category: TimeframeCategory;
  candleBased: boolean;
}

export interface TimeframeSelection {
  intervals: MarketDataInterval[];
  primary: MarketDataInterval;
}