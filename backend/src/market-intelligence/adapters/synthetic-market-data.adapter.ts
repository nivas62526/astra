import { Injectable, OnModuleInit } from '@nestjs/common';
import { createHash } from 'node:crypto';

import {
  MarketCandle,
  MarketInstrument,
  MarketSnapshot,
} from '../domain/market.types';
import { MarketDataQuery } from './market-data.adapter';
import { MarketDataAdapterRegistry } from './market-data-adapter.registry';

export const SYNTHETIC_PROVIDER_NAME = 'synthetic-fixture-v1';

const INTERVAL_MINUTES: Record<string, number> = {
  '1M': 1,
  '5M': 5,
  '15M': 15,
  '30M': 30,
  '1H': 60,
  '1D': 1_440,
  '1W': 10_080,
};

const INTERVAL_VOLATILITY: Record<string, number> = {
  '1M': 0.0004,
  '5M': 0.0009,
  '15M': 0.0015,
  '30M': 0.002,
  '1H': 0.003,
  '1D': 0.008,
  '1W': 0.02,
};

const BASE_PRICES: Record<string, number> = {
  NIFTY: 24_000,
  BANKNIFTY: 52_000,
  FINNIFTY: 23_500,
  MIDCPNIFTY: 12_000,
  SENSEX: 79_000,
  RELIANCE: 1_450,
  HDFCBANK: 1_700,
  INFY: 1_800,
  TCS: 4_100,
};

const SUPPORTED_EXCHANGES = new Set(['NSE', 'BSE']);

/**
 * Deterministic synthetic candles for development and integration testing.
 *
 * This adapter never claims to be a live market feed. Every snapshot carries
 * the provider name `synthetic-fixture-v1`, and the HTTP layer exposes the
 * same label so no client can mistake the data for a broker/provider quote.
 */
@Injectable()
export class SyntheticMarketDataAdapter implements OnModuleInit {
  constructor(private readonly registry: MarketDataAdapterRegistry) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  get providerName(): string {
    return SYNTHETIC_PROVIDER_NAME;
  }

  supports(instrument: MarketInstrument): boolean {
    return (
      SUPPORTED_EXCHANGES.has(instrument.exchange.toUpperCase()) &&
      Object.hasOwn(BASE_PRICES, instrument.symbol.toUpperCase())
    );
  }

  async getMarketSnapshot(query: MarketDataQuery): Promise<MarketSnapshot> {
    const instrument = {
      ...query.instrument,
      symbol: query.instrument.symbol.trim().toUpperCase(),
      exchange: query.instrument.exchange.trim().toUpperCase(),
      currency: query.instrument.currency.trim().toUpperCase(),
    };

    if (!this.supports(instrument)) {
      throw new Error(
        `The synthetic adapter does not provide ${instrument.exchange}:${instrument.symbol}.`,
      );
    }

    const interval = query.interval === 'TICK' ? '1M' : query.interval;
    const stepMinutes = INTERVAL_MINUTES[interval];

    if (!stepMinutes) {
      throw new Error(`Unsupported synthetic interval '${query.interval}'.`);
    }

    const limit = Math.min(Math.max(query.limit ?? 120, 10), 500);
    const stepMs = stepMinutes * 60_000;
    const end = query.to ? Date.parse(query.to) : Date.now();

    if (!Number.isFinite(end)) {
      throw new Error('The synthetic adapter received an invalid end time.');
    }

    const lastBucket = Math.floor(end / stepMs) * stepMs;
    const candles: MarketCandle[] = [];

    for (let offset = limit - 1; offset >= 0; offset -= 1) {
      const timestamp = lastBucket - offset * stepMs;
      candles.push(
        this.buildCandle(
          instrument.symbol,
          timestamp,
          interval,
          offset,
        ),
      );
    }

    return {
      instrument,
      interval,
      candles,
      source: SYNTHETIC_PROVIDER_NAME,
      fetchedAt: new Date().toISOString(),
    };
  }

  private buildCandle(
    symbol: string,
    timestamp: number,
    interval: string,
    offset: number,
  ): MarketCandle {
    const base = BASE_PRICES[symbol] ?? 1_000;
    const volatility = INTERVAL_VOLATILITY[interval] ?? 0.005;
    const bucket = Math.floor(timestamp / 60_000);
    const phase = this.noise(symbol, 'phase') * 100;
    const drift = 0.02 * Math.sin((bucket + phase) / 10_000);
    const wave =
      0.012 * Math.sin((bucket + phase) / 1_440) +
      0.004 * Math.sin((bucket + phase) / 137);
    const shock =
      (this.noise(symbol, `close:${offset}`) - 0.5) * 2 * volatility;
    const close = base * (1 + drift + wave + shock);
    const priorShock =
      (this.noise(symbol, `open:${offset}`) - 0.5) * 2 * volatility;
    const open = close * (1 - priorShock);
    const wick = volatility * (0.4 + this.noise(symbol, `wick:${offset}`));
    const high = Math.max(open, close) * (1 + wick);
    const low = Math.min(open, close) * (1 - wick);
    const volumeBase =
      symbol.includes('NIFTY') || symbol === 'SENSEX' ? 250_000 : 1_200_000;
    const volume =
      Math.round(
        volumeBase *
          (0.5 + this.noise(symbol, `volume:${offset}`)) *
          10,
      ) / 10;

    return {
      timestamp: new Date(timestamp).toISOString(),
      open: this.round(open),
      high: this.round(high),
      low: this.round(low),
      close: this.round(close),
      volume,
    };
  }

  private noise(symbol: string, key: string): number {
    const digest = createHash('sha256')
      .update(`${symbol}:${key}`)
      .digest();
    return digest.readUInt32BE(0) / 0xffffffff;
  }

  private round(value: number): number {
    return Number(value.toFixed(2));
  }
}
