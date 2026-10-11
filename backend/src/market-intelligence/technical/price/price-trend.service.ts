import { Injectable } from '@nestjs/common';

import { MarketSnapshot } from '../../domain/market.types';
import {
  PriceReturnFeatures,
  PriceTrendFeatures,
} from './price-trend.types';

@Injectable()
export class PriceTrendService {
  calculate(
    snapshot: MarketSnapshot,
    periods: number[] = [5, 10, 20, 50, 100, 200],
  ): PriceTrendFeatures {
    const candles = snapshot.candles;

    if (candles.length === 0) {
      return {
        returns: {
          absoluteChange: 0,
          percentageChange: 0,
          logReturn: 0,
        },
        trend: {
          sma: {},
          ema: {},
          wma: {},
          vwap: null,
        },
      };
    }

    const closes = candles.map((candle) => candle.close);

    const firstClose = closes[0];
    const lastClose = closes[closes.length - 1];

    const absoluteChange = lastClose - firstClose;

    const percentageChange =
      firstClose === 0
        ? 0
        : ((lastClose - firstClose) / firstClose) * 100;

    const logReturn =
      firstClose > 0 && lastClose > 0
        ? Math.log(lastClose / firstClose)
        : 0;

    const uniquePeriods = [
      ...new Set(
        periods.filter(
          (period) =>
            Number.isInteger(period) &&
            period > 0,
        ),
      ),
    ];

    const sma: Record<number, number | null> = {};
    const ema: Record<number, number | null> = {};
    const wma: Record<number, number | null> = {};

    for (const period of uniquePeriods) {
      sma[period] = this.calculateSMA(
        closes,
        period,
      );

      ema[period] = this.calculateEMA(
        closes,
        period,
      );

      wma[period] = this.calculateWMA(
        closes,
        period,
      );
    }

    return {
      returns: {
        absoluteChange: this.round(
          absoluteChange,
        ),
        percentageChange: this.round(
          percentageChange,
        ),
        logReturn: this.round(
          logReturn,
        ),
      },

      trend: {
        sma,
        ema,
        wma,
        vwap: this.calculateVWAP(
          candles,
        ),
      },
    };
  }

  private calculateSMA(
    values: number[],
    period: number,
  ): number | null {
    if (
      values.length < period ||
      period <= 0
    ) {
      return null;
    }

    const window = values.slice(
      values.length - period,
    );

    const sum = window.reduce(
      (total, value) => total + value,
      0,
    );

    return this.round(sum / period);
  }

  private calculateEMA(
    values: number[],
    period: number,
  ): number | null {
    if (
      values.length < period ||
      period <= 0
    ) {
      return null;
    }

    const initialValues = values.slice(
      0,
      period,
    );

    let ema =
      initialValues.reduce(
        (total, value) => total + value,
        0,
      ) / period;

    const multiplier =
      2 / (period + 1);

    for (
      let index = period;
      index < values.length;
      index += 1
    ) {
      ema =
        (values[index] - ema) *
          multiplier +
        ema;
    }

    return this.round(ema);
  }

  private calculateWMA(
    values: number[],
    period: number,
  ): number | null {
    if (
      values.length < period ||
      period <= 0
    ) {
      return null;
    }

    const window = values.slice(
      values.length - period,
    );

    let weightedSum = 0;
    let weightTotal = 0;

    for (
      let index = 0;
      index < window.length;
      index += 1
    ) {
      const weight = index + 1;

      weightedSum +=
        window[index] * weight;

      weightTotal += weight;
    }

    return this.round(
      weightedSum / weightTotal,
    );
  }

  private calculateVWAP(
    candles: MarketSnapshot['candles'],
  ): number | null {
    let cumulativePriceVolume = 0;
    let cumulativeVolume = 0;

    for (const candle of candles) {
      const typicalPrice =
        (candle.high +
          candle.low +
          candle.close) /
        3;

      cumulativePriceVolume +=
        typicalPrice * candle.volume;

      cumulativeVolume += candle.volume;
    }

    if (cumulativeVolume === 0) {
      return null;
    }

    return this.round(
      cumulativePriceVolume /
        cumulativeVolume,
    );
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}
