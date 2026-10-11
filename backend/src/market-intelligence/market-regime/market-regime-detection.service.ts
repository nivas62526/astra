import { Injectable } from '@nestjs/common';

import { MarketSnapshot } from '../domain/market.types';

export type MarketTrend =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL';

export type MarketVolatility =
  | 'LOW'
  | 'NORMAL'
  | 'HIGH';

export type MarketRegime =
  | 'BULLISH_TREND'
  | 'BEARISH_TREND'
  | 'LOW_VOLATILITY_RANGE'
  | 'HIGH_VOLATILITY_RANGE'
  | 'NEUTRAL_RANGE';

export interface MarketRegimeEvidence {
  returnPercentage: number;
  volatilityPercentage: number;
  priceRangePercentage: number;
  candleCount: number;
}

export interface MarketRegimeResult {
  trend: MarketTrend;
  volatility: MarketVolatility;
  regime: MarketRegime;
  confidence: number;
  evidence: MarketRegimeEvidence;
}

@Injectable()
export class MarketRegimeDetectionService {
  detect(snapshot: MarketSnapshot): MarketRegimeResult {
    const candles = snapshot.candles;

    if (candles.length < 2) {
      return {
        trend: 'NEUTRAL',
        volatility: 'NORMAL',
        regime: 'NEUTRAL_RANGE',
        confidence: 0,
        evidence: {
          returnPercentage: 0,
          volatilityPercentage: 0,
          priceRangePercentage: 0,
          candleCount: candles.length,
        },
      };
    }

    const firstClose = candles[0].close;
    const lastClose = candles[candles.length - 1].close;

    const returnPercentage =
      ((lastClose - firstClose) / firstClose) * 100;

    const returns: number[] = [];

    for (let index = 1; index < candles.length; index += 1) {
      const previousClose = candles[index - 1].close;
      const currentClose = candles[index].close;

      if (previousClose === 0) {
        continue;
      }

      returns.push(
        ((currentClose - previousClose) / previousClose) * 100,
      );
    }

    const volatilityPercentage =
      this.calculateStandardDeviation(returns);

    const highestHigh = Math.max(
      ...candles.map((candle) => candle.high),
    );

    const lowestLow = Math.min(
      ...candles.map((candle) => candle.low),
    );

    const priceRangePercentage =
      lowestLow === 0
        ? 0
        : ((highestHigh - lowestLow) / lowestLow) * 100;

    const trend = this.detectTrend(returnPercentage);

    const volatility = this.detectVolatility(
      volatilityPercentage,
    );

    const regime = this.determineRegime(
      trend,
      volatility,
    );

    const confidence = this.calculateConfidence(
      candles.length,
      returnPercentage,
      volatilityPercentage,
    );

    return {
      trend,
      volatility,
      regime,
      confidence,
      evidence: {
        returnPercentage: Number(
          returnPercentage.toFixed(4),
        ),
        volatilityPercentage: Number(
          volatilityPercentage.toFixed(4),
        ),
        priceRangePercentage: Number(
          priceRangePercentage.toFixed(4),
        ),
        candleCount: candles.length,
      },
    };
  }

  private detectTrend(
    returnPercentage: number,
  ): MarketTrend {
    if (returnPercentage >= 2) {
      return 'BULLISH';
    }

    if (returnPercentage <= -2) {
      return 'BEARISH';
    }

    return 'NEUTRAL';
  }

  private detectVolatility(
    volatilityPercentage: number,
  ): MarketVolatility {
    if (volatilityPercentage >= 2) {
      return 'HIGH';
    }

    if (volatilityPercentage <= 0.75) {
      return 'LOW';
    }

    return 'NORMAL';
  }

  private determineRegime(
    trend: MarketTrend,
    volatility: MarketVolatility,
  ): MarketRegime {
    // A clear directional trend takes precedence
    // over the volatility classification.
    if (trend === 'BULLISH') {
      return 'BULLISH_TREND';
    }

    if (trend === 'BEARISH') {
      return 'BEARISH_TREND';
    }

    // Volatility classification is used for
    // non-directional markets.
    if (volatility === 'LOW') {
      return 'LOW_VOLATILITY_RANGE';
    }

    if (volatility === 'HIGH') {
      return 'HIGH_VOLATILITY_RANGE';
    }

    return 'NEUTRAL_RANGE';
  }

  private calculateConfidence(
    candleCount: number,
    returnPercentage: number,
    volatilityPercentage: number,
  ): number {
    if (candleCount < 5) {
      return 20;
    }

    let confidence = 50;

    if (candleCount >= 10) {
      confidence += 15;
    }

    if (candleCount >= 20) {
      confidence += 15;
    }

    if (Math.abs(returnPercentage) >= 2) {
      confidence += 10;
    }

    if (volatilityPercentage > 0) {
      confidence += 10;
    }

    return Math.min(100, confidence);
  }

  private calculateStandardDeviation(
    values: number[],
  ): number {
    if (values.length === 0) {
      return 0;
    }

    const mean =
      values.reduce(
        (sum, value) => sum + value,
        0,
      ) / values.length;

    const variance =
      values.reduce(
        (sum, value) =>
          sum + Math.pow(value - mean, 2),
        0,
      ) / values.length;

    return Math.sqrt(variance);
  }
}
