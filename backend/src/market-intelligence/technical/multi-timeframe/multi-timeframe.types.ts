import {
  MarketDataInterval,
  MarketSnapshot,
} from '../../domain/market.types';

import {
  TimeframeAlignmentResult,
} from './alignment/timeframe-alignment.types';

import {
  TimeframeAnalysis,
} from './analysis/timeframe-analysis.types';

import {
  TimeframeConfluenceResult,
} from './confluence/timeframe-confluence.types';

export interface MultiTimeframeInput {
  snapshots: MarketSnapshot[];
}

export interface MultiTimeframeResult {
  intervals: MarketDataInterval[];
  analyses: TimeframeAnalysis[];
  alignment: TimeframeAlignmentResult[];
  confluence: TimeframeConfluenceResult;
}
