import { Injectable } from '@nestjs/common';

import {
  MarketCandle,
  MarketSnapshot,
} from '../domain/market.types';

@Injectable()
export class MarketDataNormalizationService {
  normalize(snapshot: MarketSnapshot): MarketSnapshot {
    const normalizedCandles = snapshot.candles
      .map((candle) => this.normalizeCandle(candle))
      .sort(
        (a, b) =>
          Date.parse(a.timestamp) -
          Date.parse(b.timestamp),
      );

    return {
      ...snapshot,
      instrument: {
        ...snapshot.instrument,
        symbol: snapshot.instrument.symbol
          .trim()
          .toUpperCase(),
        exchange: snapshot.instrument.exchange
          .trim()
          .toUpperCase(),
        currency: snapshot.instrument.currency
          .trim()
          .toUpperCase(),
      },
      candles: normalizedCandles,
    };
  }

  private normalizeCandle(candle: MarketCandle): MarketCandle {
    return {
      timestamp: new Date(candle.timestamp).toISOString(),
      open: this.normalizeNumber(candle.open),
      high: this.normalizeNumber(candle.high),
      low: this.normalizeNumber(candle.low),
      close: this.normalizeNumber(candle.close),
      volume: this.normalizeNumber(candle.volume),
    };
  }

  private normalizeNumber(value: number): number {
    return Number(value);
  }
}
