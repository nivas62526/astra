import { Injectable } from '@nestjs/common';

import { MarketSnapshot } from '../../domain/market.types';
import {
  CciFeatures,
  MomentumDirection,
  MomentumFeatures,
  MomentumValueFeatures,
  MomentumZone,
  RocFeatures,
  RsiFeatures,
  StochasticFeatures,
  WilliamsRFeatures,
} from './momentum.types';

@Injectable()
export class MomentumService {
  calculate(
    snapshot: MarketSnapshot,
    options: {
      rsiPeriod?: number;
      stochasticKPeriod?: number;
      stochasticDPeriod?: number;
      williamsRPeriod?: number;
      rocPeriod?: number;
      cciPeriod?: number;
      momentumPeriod?: number;
    } = {},
  ): MomentumFeatures {
    const rsiPeriod = this.normalizePeriod(
      options.rsiPeriod ?? 14,
    );

    const stochasticKPeriod =
      this.normalizePeriod(
        options.stochasticKPeriod ?? 14,
      );

    const stochasticDPeriod =
      this.normalizePeriod(
        options.stochasticDPeriod ?? 3,
      );

    const williamsRPeriod =
      this.normalizePeriod(
        options.williamsRPeriod ?? 14,
      );

    const rocPeriod = this.normalizePeriod(
      options.rocPeriod ?? 12,
    );

    const cciPeriod = this.normalizePeriod(
      options.cciPeriod ?? 20,
    );

    const momentumPeriod =
      this.normalizePeriod(
        options.momentumPeriod ?? 10,
      );

    return {
      rsi: this.calculateRsi(
        snapshot,
        rsiPeriod,
      ),

      stochastic: this.calculateStochastic(
        snapshot,
        stochasticKPeriod,
        stochasticDPeriod,
      ),

      williamsR: this.calculateWilliamsR(
        snapshot,
        williamsRPeriod,
      ),

      roc: this.calculateRoc(
        snapshot,
        rocPeriod,
      ),

      cci: this.calculateCci(
        snapshot,
        cciPeriod,
      ),

      momentum: this.calculateMomentum(
        snapshot,
        momentumPeriod,
      ),
    };
  }

  private calculateRsi(
    snapshot: MarketSnapshot,
    period: number,
  ): RsiFeatures {
    const closes = snapshot.candles.map(
      (candle) => candle.close,
    );

    if (closes.length <= period) {
      return {
        period,
        value: null,
        zone: null,
        direction: null,
      };
    }

    let gainSum = 0;
    let lossSum = 0;

    for (
      let index = 1;
      index <= period;
      index += 1
    ) {
      const change =
        closes[index] - closes[index - 1];

      if (change > 0) {
        gainSum += change;
      } else {
        lossSum += Math.abs(change);
      }
    }

    let averageGain = gainSum / period;
    let averageLoss = lossSum / period;

    for (
      let index = period + 1;
      index < closes.length;
      index += 1
    ) {
      const change =
        closes[index] - closes[index - 1];

      const gain = Math.max(change, 0);
      const loss = Math.max(-change, 0);

      averageGain =
        (averageGain * (period - 1) + gain) /
        period;

      averageLoss =
        (averageLoss * (period - 1) + loss) /
        period;
    }

    let value: number;

    if (averageLoss === 0) {
      value = averageGain === 0 ? 50 : 100;
    } else {
      const relativeStrength =
        averageGain / averageLoss;

      value =
        100 -
        100 /
          (1 + relativeStrength);
    }

    return {
      period,
      value: this.round(value),
      zone: this.getRsiZone(value),
      direction: this.getMomentumDirection(
        value,
        50,
      ),
    };
  }

  private calculateStochastic(
    snapshot: MarketSnapshot,
    kPeriod: number,
    dPeriod: number,
  ): StochasticFeatures {
    const candles = snapshot.candles;

    if (candles.length < kPeriod) {
      return {
        kPeriod,
        dPeriod,
        k: null,
        d: null,
        zone: null,
      };
    }

    const kValues: number[] = [];

    for (
      let index = kPeriod - 1;
      index < candles.length;
      index += 1
    ) {
      const window = candles.slice(
        index - kPeriod + 1,
        index + 1,
      );

      const highestHigh = Math.max(
        ...window.map(
          (candle) => candle.high,
        ),
      );

      const lowestLow = Math.min(
        ...window.map(
          (candle) => candle.low,
        ),
      );

      const range =
        highestHigh - lowestLow;

      const k =
        range === 0
          ? 50
          : ((candles[index].close -
              lowestLow) /
              range) *
            100;

      kValues.push(k);
    }

    const k =
      kValues[kValues.length - 1];

    const d =
      kValues.length >= dPeriod
        ? this.average(
            kValues.slice(
              kValues.length - dPeriod,
            ),
          )
        : null;

    return {
      kPeriod,
      dPeriod,
      k: this.round(k),
      d:
        d === null
          ? null
          : this.round(d),
      zone: this.getRsiZone(k),
    };
  }

  private calculateWilliamsR(
    snapshot: MarketSnapshot,
    period: number,
  ): WilliamsRFeatures {
    const candles = snapshot.candles;

    if (candles.length < period) {
      return {
        period,
        value: null,
        zone: null,
      };
    }

    const window = candles.slice(
      candles.length - period,
    );

    const highestHigh = Math.max(
      ...window.map(
        (candle) => candle.high,
      ),
    );

    const lowestLow = Math.min(
      ...window.map(
        (candle) => candle.low,
      ),
    );

    const range =
      highestHigh - lowestLow;

    const value =
      range === 0
        ? -50
        : ((highestHigh -
            candles[candles.length - 1].close) /
            range) *
          -100;

    return {
      period,
      value: this.round(value),
      zone:
        value <= -80
          ? 'OVERSOLD'
          : value >= -20
            ? 'OVERBOUGHT'
            : 'NEUTRAL',
    };
  }

  private calculateRoc(
    snapshot: MarketSnapshot,
    period: number,
  ): RocFeatures {
    const closes = snapshot.candles.map(
      (candle) => candle.close,
    );

    if (closes.length <= period) {
      return {
        period,
        value: null,
        direction: null,
      };
    }

    const previous =
      closes[closes.length - 1 - period];

    const current =
      closes[closes.length - 1];

    const value =
      previous === 0
        ? null
        : ((current - previous) /
            previous) *
          100;

    return {
      period,
      value:
        value === null
          ? null
          : this.round(value),
      direction:
        value === null
          ? null
          : this.getMomentumDirection(
              value,
              0,
            ),
    };
  }

  private calculateCci(
    snapshot: MarketSnapshot,
    period: number,
  ): CciFeatures {
    const candles = snapshot.candles;

    if (candles.length < period) {
      return {
        period,
        value: null,
        zone: null,
      };
    }

    const typicalPrices =
      candles.map(
        (candle) =>
          (candle.high +
            candle.low +
            candle.close) /
          3,
      );

    const window =
      typicalPrices.slice(
        typicalPrices.length - period,
      );

    const mean = this.average(window);

    const meanDeviation =
      this.average(
        window.map((value) =>
          Math.abs(value - mean),
        ),
      );

    if (meanDeviation === 0) {
      return {
        period,
        value: 0,
        zone: 'NEUTRAL',
      };
    }

    const current =
      window[window.length - 1];

    const value =
      (current - mean) /
      (0.015 * meanDeviation);

    return {
      period,
      value: this.round(value),
      zone:
        value <= -100
          ? 'OVERSOLD'
          : value >= 100
            ? 'OVERBOUGHT'
            : 'NEUTRAL',
    };
  }

  private calculateMomentum(
    snapshot: MarketSnapshot,
    period: number,
  ): MomentumValueFeatures {
    const closes = snapshot.candles.map(
      (candle) => candle.close,
    );

    if (closes.length <= period) {
      return {
        period,
        value: null,
        direction: null,
      };
    }

    const current =
      closes[closes.length - 1];

    const previous =
      closes[closes.length - 1 - period];

    const value = current - previous;

    return {
      period,
      value: this.round(value),
      direction: this.getMomentumDirection(
        value,
        0,
      ),
    };
  }

  private getRsiZone(
    value: number,
  ): MomentumZone {
    if (value <= 30) {
      return 'OVERSOLD';
    }

    if (value >= 70) {
      return 'OVERBOUGHT';
    }

    return 'NEUTRAL';
  }

  private getMomentumDirection(
    value: number,
    neutralValue: number,
  ): MomentumDirection {
    if (value > neutralValue) {
      return 'BULLISH';
    }

    if (value < neutralValue) {
      return 'BEARISH';
    }

    return 'NEUTRAL';
  }

  private normalizePeriod(
    period: number,
  ): number {
    if (
      !Number.isInteger(period) ||
      period <= 0
    ) {
      throw new Error(
        'Momentum indicator periods must be positive integers.',
      );
    }

    return period;
  }

  private average(values: number[]): number {
    if (values.length === 0) {
      return 0;
    }

    return (
      values.reduce(
        (sum, value) => sum + value,
        0,
      ) / values.length
    );
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}
