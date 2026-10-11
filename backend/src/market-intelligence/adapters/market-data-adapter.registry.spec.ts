import { MarketDataAdapterRegistry } from './market-data-adapter.registry';
import {
  MarketDataAdapter,
  MarketDataQuery,
} from './market-data.adapter';
import {
  MarketInstrument,
  MarketSnapshot,
} from '../domain/market.types';

describe('MarketDataAdapterRegistry', () => {
  let registry: MarketDataAdapterRegistry;

  const instrument: MarketInstrument = {
    symbol: 'TEST_ASSET',
    exchange: 'NSE',
    assetType: 'EQUITY',
    currency: 'INR',
  };

  const snapshot: MarketSnapshot = {
    instrument,
    interval: '1D',
    candles: [],
    source: 'test-provider',
    fetchedAt: '2026-09-14T10:00:00Z',
  };

  const createAdapter = (
    providerName: string,
    supported = true,
  ): MarketDataAdapter => ({
    providerName,

    supports: () => supported,

    getMarketSnapshot: async (
      _query: MarketDataQuery,
    ) => snapshot,
  });

  beforeEach(() => {
    registry = new MarketDataAdapterRegistry();
  });

  it('should register a market data adapter', () => {
    registry.register(createAdapter('test-provider'));

    expect(registry.getRegisteredProviders()).toEqual([
      'test-provider',
    ]);
  });

  it('should not register the same provider twice', () => {
    registry.register(createAdapter('test-provider'));
    registry.register(createAdapter('test-provider'));

    expect(registry.getRegisteredProviders()).toEqual([
      'test-provider',
    ]);
  });

  it('should select a supporting adapter', () => {
    registry.register(
      createAdapter('unsupported-provider', false),
    );
    registry.register(
      createAdapter('test-provider', true),
    );

    const adapter = registry.getAdapter(instrument);

    expect(adapter.providerName).toBe('test-provider');
  });

  it('should throw when no adapter supports the instrument', () => {
    registry.register(
      createAdapter('unsupported-provider', false),
    );

    expect(() =>
      registry.getAdapter(instrument),
    ).toThrow(
      'No market data adapter supports NSE:TEST_ASSET',
    );
  });

  it('should retrieve market data through the selected adapter', async () => {
    registry.register(createAdapter('test-provider'));

    const result = await registry.getMarketSnapshot({
      instrument,
      interval: '1D',
    });

    expect(result).toEqual(snapshot);
  });
});
