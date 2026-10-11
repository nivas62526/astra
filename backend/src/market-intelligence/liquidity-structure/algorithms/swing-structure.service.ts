import { Injectable } from '@nestjs/common';

import type { MarketSnapshot } from '../../domain/market.types';
import { FibonacciSwingService } from '../../technical/fibonacci/swing/fibonacci-swing.service';
import type {
  LiquidityStructureConfiguration,
  LiquidityStructureSwing,
} from '../liquidity-structure.types';

@Injectable()
export class SwingStructureService {
  constructor(private readonly fibonacciSwing: FibonacciSwingService) {}

  analyze(
    snapshot: MarketSnapshot,
    configuration: Required<LiquidityStructureConfiguration>,
  ): LiquidityStructureSwing[] {
    const analysis = this.fibonacciSwing.analyze(snapshot, {
      leftBars: configuration.leftBars,
      rightBars: configuration.rightBars,
      minStrength: 0,
      maxPointsPerSide: Math.max(20, snapshot.candles.length),
    });
    const confirmed = [...analysis.swingHighs, ...analysis.swingLows]
      .sort(
        (left, right) => left.index - right.index || left.price - right.price,
      )
      .map((point) => ({
        index: point.index,
        type:
          point.type === 'SWING_HIGH' ? ('HIGH' as const) : ('LOW' as const),
        price: point.price,
        pivotTime: point.timestamp,
        confirmedAt:
          snapshot.candles[point.index + configuration.rightBars]?.timestamp ??
          null,
      }));

    const previousByType = new Map<'HIGH' | 'LOW', number>();
    const swings: LiquidityStructureSwing[] = confirmed.map((point) => {
      const previous = previousByType.get(point.type);
      const label =
        previous === undefined
          ? 'NONE'
          : point.type === 'HIGH'
            ? point.price > previous
              ? 'HH'
              : 'LH'
            : point.price > previous
              ? 'HL'
              : 'LL';
      previousByType.set(point.type, point.price);
      return {
        id: `swing-${point.type.toLowerCase()}-${point.index}`,
        type: point.type,
        label,
        price: point.price,
        pivotTime: point.pivotTime,
        confirmedAt: point.confirmedAt,
        state: 'CONFIRMED',
        source: 'FIBONACCI_SWING_ENGINE',
      };
    });

    return [...swings, ...this.unconfirmedTail(snapshot, configuration)].sort(
      (left, right) =>
        left.pivotTime.localeCompare(right.pivotTime) ||
        left.id.localeCompare(right.id),
    );
  }

  private unconfirmedTail(
    snapshot: MarketSnapshot,
    configuration: Required<LiquidityStructureConfiguration>,
  ): LiquidityStructureSwing[] {
    const candles = snapshot.candles;
    const start = Math.max(
      configuration.leftBars,
      candles.length - configuration.rightBars,
    );
    const candidates: LiquidityStructureSwing[] = [];
    for (let index = start; index < candles.length; index += 1) {
      const candle = candles[index];
      const left = candles.slice(
        Math.max(0, index - configuration.leftBars),
        index,
      );
      if (left.length !== configuration.leftBars) continue;
      if (left.every((item) => candle.high > item.high)) {
        candidates.push({
          id: `swing-high-${index}`,
          type: 'HIGH',
          label: 'NONE',
          price: candle.high,
          pivotTime: candle.timestamp,
          confirmedAt: null,
          state: 'UNCONFIRMED',
          source: 'FIBONACCI_SWING_ENGINE',
        });
      }
      if (left.every((item) => candle.low < item.low)) {
        candidates.push({
          id: `swing-low-${index}`,
          type: 'LOW',
          label: 'NONE',
          price: candle.low,
          pivotTime: candle.timestamp,
          confirmedAt: null,
          state: 'UNCONFIRMED',
          source: 'FIBONACCI_SWING_ENGINE',
        });
      }
    }
    return candidates;
  }
}
