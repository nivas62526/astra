import { Injectable } from '@nestjs/common';

import {
  MarketDataAdapter,
  MarketDataQuery,
} from './market-data.adapter';
import {
  MarketInstrument,
  MarketSnapshot,
} from '../domain/market.types';

@Injectable()
export class MarketDataAdapterRegistry {
  private readonly adapters: MarketDataAdapter[] = [];

  register(adapter: MarketDataAdapter): void {
    const alreadyRegistered = this.adapters.some(
      (existing) =>
        existing.providerName === adapter.providerName,
    );

    if (!alreadyRegistered) {
      this.adapters.push(adapter);
    }
  }

  getAdapter(
    instrument: MarketInstrument,
  ): MarketDataAdapter {
    const adapter = this.adapters.find((candidate) =>
      candidate.supports(instrument),
    );

    if (!adapter) {
      throw new Error(
        `No market data adapter supports ${instrument.exchange}:${instrument.symbol}`,
      );
    }

    return adapter;
  }

  async getMarketSnapshot(
    query: MarketDataQuery,
  ): Promise<MarketSnapshot> {
    const adapter = this.getAdapter(query.instrument);

    return adapter.getMarketSnapshot(query);
  }

  getRegisteredProviders(): string[] {
    return this.adapters.map(
      (adapter) => adapter.providerName,
    );
  }
}
