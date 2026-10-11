import { Injectable } from '@nestjs/common';

import {
  MarketDataInterval,
} from '../../../domain/market.types';

import {
  TIMEFRAME_DEFINITIONS,
} from './timeframe.config';

import {
  TimeframeDefinition,
} from './timeframe.types';

@Injectable()
export class TimeframeService {
  get(
    interval: MarketDataInterval,
  ): TimeframeDefinition {
    const definition =
      TIMEFRAME_DEFINITIONS.find(
        (item) =>
          item.interval === interval,
      );

    if (!definition) {
      throw new Error(
        `Unsupported market timeframe: ${interval}`,
      );
    }

    return definition;
  }

  getAll(): TimeframeDefinition[] {
    return [...TIMEFRAME_DEFINITIONS];
  }

  sort(
    intervals: MarketDataInterval[],
  ): MarketDataInterval[] {
    return [...intervals].sort(
      (a, b) =>
        this.get(a).rank -
        this.get(b).rank,
    );
  }

  isHigher(
    first: MarketDataInterval,
    second: MarketDataInterval,
  ): boolean {
    return (
      this.get(first).rank >
      this.get(second).rank
    );
  }

  isLower(
    first: MarketDataInterval,
    second: MarketDataInterval,
  ): boolean {
    return (
      this.get(first).rank <
      this.get(second).rank
    );
  }

  isComparable(
    interval: MarketDataInterval,
  ): boolean {
    return this.get(interval).candleBased;
  }
}