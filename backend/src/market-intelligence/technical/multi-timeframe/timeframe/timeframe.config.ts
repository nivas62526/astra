import {
  MarketDataInterval,
} from '../../../domain/market.types';

import {
  TimeframeDefinition,
} from './timeframe.types';

export const TIMEFRAME_DEFINITIONS:
  TimeframeDefinition[] = [
    {
      interval: 'TICK',
      rank: 0,
      durationMinutes: 0,
      category: 'MICRO',
      candleBased: false,
    },
    {
      interval: '1M',
      rank: 1,
      durationMinutes: 1,
      category: 'MICRO',
      candleBased: true,
    },
    {
      interval: '5M',
      rank: 2,
      durationMinutes: 5,
      category: 'MICRO',
      candleBased: true,
    },
    {
      interval: '15M',
      rank: 3,
      durationMinutes: 15,
      category: 'INTRADAY',
      candleBased: true,
    },
    {
      interval: '30M',
      rank: 4,
      durationMinutes: 30,
      category: 'INTRADAY',
      candleBased: true,
    },
    {
      interval: '1H',
      rank: 5,
      durationMinutes: 60,
      category: 'INTRADAY',
      candleBased: true,
    },
    {
      interval: '1D',
      rank: 6,
      durationMinutes: 1440,
      category: 'SWING',
      candleBased: true,
    },
    {
      interval: '1W',
      rank: 7,
      durationMinutes: 10080,
      category: 'POSITION',
      candleBased: true,
    },
  ];

export const TIMEFRAME_INTERVALS:
  MarketDataInterval[] =
  TIMEFRAME_DEFINITIONS.map(
    (definition) => definition.interval,
  );