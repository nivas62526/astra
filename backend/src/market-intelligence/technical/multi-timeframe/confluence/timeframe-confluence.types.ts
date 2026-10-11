import {
  MarketDataInterval,
} from '../../../domain/market.types';

import {
  TimeframeTrend,
} from '../analysis/timeframe-analysis.types';

export type ConfluenceState =
  | 'ALIGNED'
  | 'MIXED'
  | 'CONFLICTING'
  | 'INSUFFICIENT';

export interface TimeframeConfluenceResult {
  state: ConfluenceState;
  dominantTrend: TimeframeTrend;
  agreementScore: number;
  weightedAgreementScore: number;
  bullishTimeframes: MarketDataInterval[];
  bearishTimeframes: MarketDataInterval[];
  neutralTimeframes: MarketDataInterval[];
  conflicts: MarketDataInterval[][];
}
