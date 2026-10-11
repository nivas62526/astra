import { MarketDataQualityService } from './data-quality.service';

describe('MarketDataQualityService', () => {
  let service: MarketDataQualityService;

  beforeEach(() => {
    service = new MarketDataQualityService();
  });

  it('should accept valid market candles', () => {
    const result = service.validate({
      instrument: {
        symbol: 'NIFTY50',
        exchange: 'NSE',
        assetType: 'INDEX',
        currency: 'INR',
      },
      interval: '5M',
      source: 'TEST',
      fetchedAt: '2026-09-27T10:00:00.000Z',
      candles: [
        {
          timestamp: '2026-09-27T09:15:00.000Z',
          open: 25000,
          high: 25100,
          low: 24950,
          close: 25080,
          volume: 100000,
        },
        {
          timestamp: '2026-09-27T09:20:00.000Z',
          open: 25080,
          high: 25150,
          low: 25050,
          close: 25120,
          volume: 120000,
        },
      ],
    });

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.score).toBe(100);
  });

  it('should reject invalid OHLC relationships', () => {
    const result = service.validate({
      instrument: {
        symbol: 'TEST',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
      },
      interval: '1D',
      source: 'TEST',
      fetchedAt: '2026-09-27T10:00:00.000Z',
      candles: [
        {
          timestamp: '2026-09-27T09:15:00.000Z',
          open: 100,
          high: 90,
          low: 80,
          close: 95,
          volume: 1000,
        },
      ],
    });

    expect(result.valid).toBe(false);
    expect(
      result.issues.some(
        (issue) => issue.code === 'INVALID_OHLC',
      ),
    ).toBe(true);
  });

  it('should detect duplicate timestamps', () => {
    const result = service.validate({
      instrument: {
        symbol: 'TEST',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
      },
      interval: '5M',
      source: 'TEST',
      fetchedAt: '2026-09-27T10:00:00.000Z',
      candles: [
        {
          timestamp: '2026-09-27T09:15:00.000Z',
          open: 100,
          high: 105,
          low: 95,
          close: 103,
          volume: 1000,
        },
        {
          timestamp: '2026-09-27T09:15:00.000Z',
          open: 103,
          high: 107,
          low: 101,
          close: 106,
          volume: 1100,
        },
      ],
    });

    expect(result.valid).toBe(false);
    expect(
      result.issues.some(
        (issue) => issue.code === 'DUPLICATE_TIMESTAMP',
      ),
    ).toBe(true);
  });

  it('should detect out-of-order candles', () => {
    const result = service.validate({
      instrument: {
        symbol: 'TEST',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
      },
      interval: '5M',
      source: 'TEST',
      fetchedAt: '2026-09-27T10:00:00.000Z',
      candles: [
        {
          timestamp: '2026-09-27T09:20:00.000Z',
          open: 100,
          high: 105,
          low: 95,
          close: 103,
          volume: 1000,
        },
        {
          timestamp: '2026-09-27T09:15:00.000Z',
          open: 103,
          high: 107,
          low: 101,
          close: 106,
          volume: 1100,
        },
      ],
    });

    expect(result.valid).toBe(false);
    expect(
      result.issues.some(
        (issue) => issue.code === 'OUT_OF_ORDER',
      ),
    ).toBe(true);
  });
});
