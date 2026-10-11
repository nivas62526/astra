import { Injectable } from '@nestjs/common';

import type { MarketSnapshot } from '../../domain/market.types';
import type {
  LiquidityStructureEvent,
  LiquidityStructureSwing,
} from '../liquidity-structure.types';

@Injectable()
export class StructureEventService {
  detect(
    snapshot: MarketSnapshot,
    swings: readonly LiquidityStructureSwing[],
    bias: 'BULLISH' | 'BEARISH' | 'RANGE' | 'MIXED',
    closeBufferPercentage: number,
  ): LiquidityStructureEvent[] {
    if (snapshot.candles.length < 2) return [];
    const confirmed = swings.filter((swing) => swing.state === 'CONFIRMED');
    const previous = snapshot.candles.at(-2)!;
    const current = snapshot.candles.at(-1)!;
    const latestHigh = [...confirmed]
      .filter((swing) => swing.type === 'HIGH')
      .at(-1);
    const latestLow = [...confirmed]
      .filter((swing) => swing.type === 'LOW')
      .at(-1);
    const events: LiquidityStructureEvent[] = [];
    const add = (
      type: LiquidityStructureEvent['type'],
      direction: LiquidityStructureEvent['direction'],
      level: LiquidityStructureSwing,
      confirmedBreak: boolean,
    ) =>
      events.push({
        id: `event-${type.toLowerCase()}-${level.id}-${current.timestamp}`,
        type,
        direction,
        level: level.price,
        triggerTime: current.timestamp,
        triggerClose: current.close,
        confirmed: confirmedBreak,
        referenceSwingId: level.id,
        ruleVersion: 'LMSE-1.0',
      });
    const above = (price: number) =>
      current.close > price * (1 + closeBufferPercentage / 100);
    const below = (price: number) =>
      current.close < price * (1 - closeBufferPercentage / 100);
    if (
      latestHigh &&
      previous.close <= latestHigh.price &&
      current.high > latestHigh.price
    ) {
      add(
        bias === 'BEARISH'
          ? 'CHOCH'
          : above(latestHigh.price)
            ? 'BOS'
            : 'WICK_CROSS',
        'BULLISH',
        latestHigh,
        above(latestHigh.price),
      );
    }
    if (
      latestLow &&
      previous.close >= latestLow.price &&
      current.low < latestLow.price
    ) {
      add(
        bias === 'BULLISH'
          ? 'CHOCH'
          : below(latestLow.price)
            ? 'BOS'
            : 'WICK_CROSS',
        'BEARISH',
        latestLow,
        below(latestLow.price),
      );
    }
    return events.sort((left, right) => left.id.localeCompare(right.id));
  }
}
