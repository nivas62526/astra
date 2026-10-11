import { MarketDataInterval, MarketInstrument, MarketSnapshot } from '../domain/market.types';

export interface MarketDataQuery {
  instrument: MarketInstrument;
  interval: MarketDataInterval;
  from?: string;
  to?: string;
  limit?: number;
}

export interface MarketDataAdapter {
  readonly providerName: string;

  supports(instrument: MarketInstrument): boolean;

  getMarketSnapshot(
    query: MarketDataQuery,
  ): Promise<MarketSnapshot>;
}
