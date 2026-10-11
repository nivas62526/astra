import { MarketDataNormalizationService } from './market-normalization.service';

describe('MarketDataNormalizationService', () => {
  let service: MarketDataNormalizationService;

  beforeEach(() => {
    service = new MarketDataNormalizationService();
  });

  it('should normalize instrument metadata', () => {
    const result = service.normalize({
      instrument: {
        symbol: '  suzlon  ',
        exchange: ' nse ',
        assetType: 'EQUITY',
        currency: ' inr ',
      },
      interval: '1D',
      candles: [],
      source: 'test',
      fetchedAt: '2026-09-14T10:00:00Z',
    });

    expect(result.instrument.symbol).toBe('SUZLON');
    expect(result.instrument.exchange).toBe('NSE');
    expect(result.instrument.currency).toBe('INR');
  });

  it('should normalize timestamps to ISO format', () => {
    const result = service.normalize({
      instrument: {
        symbol: 'SUZLON',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
      },
      interval: '1D',
      candles: [
        {
          timestamp: '2026-09-14 10:00:00',
          open: 50,
          high: 52,
          low: 49,
          close: 51,
          volume: 1000,
        },
      ],
      source: 'test',
      fetchedAt: '2026-09-14T10:00:00Z',
    });

    expect(result.candles[0].timestamp).toBe(
      new Date('2026-09-14 10:00:00').toISOString(),
    );
  });

  it('should sort candles chronologically', () => {
    const result = service.normalize({
      instrument: {
        symbol: 'SUZLON',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
      },
      interval: '1D',
      candles: [
        {
          timestamp: '2026-09-14T11:00:00Z',
          open: 51,
          high: 53,
          low: 50,
          close: 52,
          volume: 1200,
        },
        {
          timestamp: '2026-09-14T09:00:00Z',
          open: 49,
          high: 51,
          low: 48,
          close: 50,
          volume: 900,
        },
      ],
      source: 'test',
      fetchedAt: '2026-09-14T12:00:00Z',
    });

    expect(result.candles[0].timestamp).toBe(
      '2026-09-14T09:00:00.000Z',
    );

    expect(result.candles[1].timestamp).toBe(
      '2026-09-14T11:00:00.000Z',
    );
  });

  it('should preserve OHLCV values', () => {
    const result = service.normalize({
      instrument: {
        symbol: 'SUZLON',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
      },
      interval: '1D',
      candles: [
        {
          timestamp: '2026-09-14T10:00:00Z',
          open: 50.25,
          high: 52.75,
          low: 49.5,
          close: 51.8,
          volume: 125000,
        },
      ],
      source: 'test',
      fetchedAt: '2026-09-14T11:00:00Z',
    });

    expect(result.candles[0]).toEqual({
      timestamp: '2026-09-14T10:00:00.000Z',
      open: 50.25,
      high: 52.75,
      low: 49.5,
      close: 51.8,
      volume: 125000,
    });
  });
});
