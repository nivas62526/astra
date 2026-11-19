import { SyntheticMarketDataAdapter } from './synthetic-market-data.adapter';

describe('SyntheticMarketDataAdapter', () => {
  it('registers itself and labels every snapshot as synthetic', async () => {
    const registry = { register: jest.fn() };
    const adapter = new SyntheticMarketDataAdapter(registry as never);

    adapter.onModuleInit();
    expect(registry.register).toHaveBeenCalledWith(adapter);

    const snapshot = await adapter.getMarketSnapshot({
      instrument: {
        symbol: 'NIFTY',
        exchange: 'NSE',
        assetType: 'INDEX',
        currency: 'INR',
      },
      interval: '1D',
      limit: 30,
      to: '2026-11-19T10:00:00.000Z',
    });

    expect(snapshot.source).toBe('synthetic-fixture-v1');
    expect(snapshot.candles).toHaveLength(30);
    expect(snapshot.candles.every((candle) => candle.high >= candle.low)).toBe(
      true,
    );
    expect(
      snapshot.candles.every(
        (candle) =>
          candle.high >= candle.open &&
          candle.high >= candle.close &&
          candle.low <= candle.open &&
          candle.low <= candle.close,
      ),
    ).toBe(true);
  });

  it('is reproducible for the same instrument, interval and end time', async () => {
    const adapter = new SyntheticMarketDataAdapter({
      register: jest.fn(),
    } as never);
    const query = {
      instrument: {
        symbol: 'BANKNIFTY',
        exchange: 'NSE',
        assetType: 'INDEX' as const,
        currency: 'INR',
      },
      interval: '15M' as const,
      limit: 50,
      to: '2026-11-19T10:00:00.000Z',
    };

    const first = await adapter.getMarketSnapshot(query);
    const second = await adapter.getMarketSnapshot(query);

    expect(first.candles).toEqual(second.candles);
  });

  it('declines unsupported symbols instead of inventing data', () => {
    const adapter = new SyntheticMarketDataAdapter({
      register: jest.fn(),
    } as never);

    expect(
      adapter.supports({
        symbol: 'NOT_REAL',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
      }),
    ).toBe(false);
  });
});
