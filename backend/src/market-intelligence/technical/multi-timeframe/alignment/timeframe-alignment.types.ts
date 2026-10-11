import {
  MarketDataInterval,
} from '../../../domain/market.types';

export type TimeframeDataStatus =
  | 'ALIGNED'
  | 'STALE'
  | 'MISSING'
  | 'INVALID';

export interface TimeframeDataReference {
  interval: MarketDataInterval;
  latestTimestamp: string | null;
  fetchedAt: string | null;
}

export interface TimeframeAlignmentResult {
  interval: MarketDataInterval;
  status: TimeframeDataStatus;
  latestTimestamp: string | null;
  referenceTimestamp: string | null;
  ageMilliseconds: number | null;
}
