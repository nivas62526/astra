import { Injectable } from '@nestjs/common';

import { MarketSnapshot } from '../../domain/market.types';
import {
  AtrFeatures,
  BollingerFeatures,
  HistoricalVolatilityFeatures,
  VolatilityFeatures,
  VolatilityZone,
} from './volatility.types';

@Injectable()
export class VolatilityService {
  calculate(
    snapshot: MarketSnapshot,
    options: {
      atrPeriod?: number;
      bollingerPeriod?: number;
      bollingerStandardDeviations?: number;
      historicalVolatilityPeriod?: number;
      annualizeHistoricalVolatility?: boolean;
    } = {},
  ): VolatilityFeatures {
    const atrPeriod = this.normalizePeriod(
      options.atrPeriod ?? 14,
    );

    const bollingerPeriod = this.normalizePeriod(
      options.bollingerPeriod ?? 20,
    );

    const bollingerStandardDeviations =
      options.bollingerStandardDeviations ?? 2;

    if (
      !Number.isFinite(
        bollingerStandardDeviations,
      ) ||
      bollingerStandardDeviations <= 0
    ) {
      throw new Error(
        'Bollinger standard deviations must be greater than zero.',
      );
    }

    const historicalVolatilityPeriod =
      this.normalizePeriod(
        options.historicalVolatilityPeriod ?? 20,
      );

    const annualizeHistoricalVolatility =
      options.annualizeHistoricalVolatility ?? true;

    const atr = this.calculateAtr(
      snapshot,
      atrPeriod,
    );

    const bollinger = this.calculateBollinger(
      snapshot,
      bollingerPeriod,
      bollingerStandardDeviations,
    );

    const historical =
      this.calculateHistoricalVolatility(
        snapshot,
        historicalVolatilityPeriod,
        annualizeHistoricalVolatility,
      );

    return {
      zone: this.determineZone(
        atr.value,
        bollinger.bandwidth,
        historical.value,
      ),
      atr,
      bollinger,
      historical,
    };
  }

  private calculateAtr(
    snapshot: MarketSnapshot,
    period: number,
  ): AtrFeatures {
    const candles = snapshot.candles;

    if (candles.length < 2) {
      return {
        period,
        value: null,
        trueRange: null,
      };
    }

    const trueRanges: number[] = [];

    for (let index = 1; index < candles.length; index += 1) {
      const current = candles[index];
      const previous = candles[index - 1];

      const trueRange = Math.max(
        current.high - current.low,
        Math.abs(
          current.high - previous.close,
        ),
        Math.abs(
          current.low - previous.close,
        ),
      );

      trueRanges.push(trueRange);
    }

    if (trueRanges.length < period) {
      return {
        period,
        value: null,
        trueRange:
          trueRanges[trueRanges.length - 1] ??
          null,
      };
    }

    const initialAtr = this.average(
      trueRanges.slice(0, period),
    );

    let atr = initialAtr;

    for (
      let index = period;
      index < trueRanges.length;
      index += 1
    ) {
      atr =
        (atr * (period - 1) +
          trueRanges[index]) /
        period;
    }

    return {
      period,
      value: this.round(atr),
      trueRange: this.round(
        trueRanges[trueRanges.length - 1],
      ),
    };
  }

  private calculateBollinger(
    snapshot: MarketSnapshot,
    period: number,
    standardDeviations: number,
  ): BollingerFeatures {
    const closes = snapshot.candles.map(
      (candle) => candle.close,
    );

    if (closes.length < period) {
      return {
        period,
        standardDeviations,
        middle: null,
        upper: null,
        lower: null,
        percentB: null,
        bandwidth: null,
      };
    }

    const window = closes.slice(
      closes.length - period,
    );

    const middle = this.average(window);

    const standardDeviation =
      this.standardDeviation(window);

    const upper =
      middle +
      standardDeviations *
        standardDeviation;

    const lower =
      middle -
      standardDeviations *
        standardDeviation;

    const current =
      closes[closes.length - 1];

    const range = upper - lower;

    const percentB =
      range === 0
        ? 0.5
        : (current - lower) / range;

    const bandwidth =
      middle === 0
        ? 0
        : (range / middle) * 100;

    return {
      period,
      standardDeviations,
      middle: this.round(middle),
      upper: this.round(upper),
      lower: this.round(lower),
      percentB: this.round(percentB),
      bandwidth: this.round(bandwidth),
    };
  }

  private calculateHistoricalVolatility(
    snapshot: MarketSnapshot,
    period: number,
    annualize: boolean,
  ): HistoricalVolatilityFeatures {
    const closes = snapshot.candles.map(
      (candle) => candle.close,
    );

    if (closes.length <= period) {
      return {
        period,
        value: null,
        annualized: annualize,
      };
    }

    const logReturns: number[] = [];

    for (
      let index = 1;
      index < closes.length;
      index += 1
    ) {
      const previous = closes[index - 1];
      const current = closes[index];

      if (
        previous <= 0 ||
        current <= 0
      ) {
        continue;
      }

      logReturns.push(
        Math.log(current / previous),
      );
    }

    if (logReturns.length < period) {
      return {
        period,
        value: null,
        annualized: annualize,
      };
    }

    const window = logReturns.slice(
      logReturns.length - period,
    );

    let volatility =
      this.standardDeviation(window);

    if (annualize) {
      volatility *= Math.sqrt(252);
    }

    return {
      period,
      value: this.round(volatility * 100),
      annualized: annualize,
    };
  }

  private determineZone(
    atr: number | null,
    bandwidth: number | null,
    historical: number | null,
  ): VolatilityZone | null {
    const available = [
      atr,
      bandwidth,
      historical,
    ].filter(
      (value): value is number =>
        value !== null &&
        Number.isFinite(value),
    );

    if (available.length === 0) {
      return null;
    }

    const average = this.average(
      available,
    );

    if (average <= 1) {
      return 'LOW';
    }

    if (average >= 5) {
      return 'HIGH';
    }

    return 'NORMAL';
  }

  private normalizePeriod(
    period: number,
  ): number {
    if (
      !Number.isInteger(period) ||
      period <= 0
    ) {
      throw new Error(
        'Volatility indicator periods must be positive integers.',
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

  private standardDeviation(
    values: number[],
  ): number {
    if (values.length === 0) {
      return 0;
    }

    const mean = this.average(values);

    const variance =
      this.average(
        values.map(
          (value) =>
            Math.pow(value - mean, 2),
        ),
      );

    return Math.sqrt(variance);
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}
