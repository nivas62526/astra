import { Injectable } from '@nestjs/common';

import type { MarketSnapshot } from '../../domain/market.types';
import type { SupportResistanceLevel } from '../../technical/support-resistance/support-resistance.types';
import type {
  BreakoutCandidate,
  SweepCandidate,
} from '../liquidity-structure.types';

@Injectable()
export class BreakoutSweepService {
  analyze(
    snapshot: MarketSnapshot,
    levels: readonly SupportResistanceLevel[],
    closeBufferPercentage: number,
    relativeVolume: number | null,
  ): {
    readonly breakouts: readonly BreakoutCandidate[];
    readonly sweeps: readonly SweepCandidate[];
  } {
    if (snapshot.candles.length < 2) return { breakouts: [], sweeps: [] };
    const previous = snapshot.candles.at(-2)!;
    const current = snapshot.candles.at(-1)!;
    const breakouts: BreakoutCandidate[] = [];
    const sweeps: SweepCandidate[] = [];
    for (const level of [...levels].sort(
      (left, right) =>
        left.price - right.price || left.type.localeCompare(right.type),
    )) {
      const buffer = level.price * (closeBufferPercentage / 100);
      const volumeConfirmation =
        relativeVolume === null
          ? ('UNAVAILABLE' as const)
          : relativeVolume > 1
            ? ('CONFIRMED' as const)
            : ('NOT_CONFIRMED' as const);
      if (level.type === 'RESISTANCE') {
        if (
          previous.close <= level.price &&
          current.close > level.price + buffer
        ) {
          breakouts.push({
            id: `breakout-bullish-${level.price}-${current.timestamp}`,
            direction: 'BULLISH',
            level: level.price,
            triggerTime: current.timestamp,
            closeBeyondLevelPercentage: this.percentage(
              level.price,
              current.close,
            ),
            confirmed: true,
            volumeConfirmation,
          });
        } else if (
          previous.close <= level.price &&
          current.high > level.price &&
          current.close <= level.price
        ) {
          sweeps.push({
            id: `sweep-bearish-${level.price}-${current.timestamp}`,
            direction: 'BEARISH',
            level: level.price,
            triggerTime: current.timestamp,
            rule: 'CROSS_AND_CLOSE_BACK',
            caveat:
              'Potential sweep from candle behavior only; no order-book liquidity was observed.',
          });
        }
      } else if (
        previous.close >= level.price &&
        current.close < level.price - buffer
      ) {
        breakouts.push({
          id: `breakout-bearish-${level.price}-${current.timestamp}`,
          direction: 'BEARISH',
          level: level.price,
          triggerTime: current.timestamp,
          closeBeyondLevelPercentage: this.percentage(
            level.price,
            current.close,
          ),
          confirmed: true,
          volumeConfirmation,
        });
      } else if (
        previous.close >= level.price &&
        current.low < level.price &&
        current.close >= level.price
      ) {
        sweeps.push({
          id: `sweep-bullish-${level.price}-${current.timestamp}`,
          direction: 'BULLISH',
          level: level.price,
          triggerTime: current.timestamp,
          rule: 'CROSS_AND_CLOSE_BACK',
          caveat:
            'Potential sweep from candle behavior only; no order-book liquidity was observed.',
        });
      }
    }
    return { breakouts, sweeps };
  }

  private percentage(level: number, close: number): number {
    return Number(((Math.abs(close - level) / level) * 100).toFixed(8));
  }
}
