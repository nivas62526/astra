import { PriceTrendService } from './price-trend.service';

describe('PriceTrendService', () => {
  let service: PriceTrendService;

  beforeEach(() => {
    service = new PriceTrendService();
  });

  const createSnapshot = (
    closes: number[],
  ) => ({
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'NSE',
      assetType: 'EQUITY' as const,
      currency: 'INR',
    },

    interval: '1D' as const,

    candles: closes.map(
      (close, index) => ({
        timestamp: `2026-01-${String(
          index + 1,
        ).padStart(2, '0')}T10:00:00.000Z`,
        open: close,
        high: close * 1.01,
        low: close * 0.99,
        close,
        volume: 1000,
      }),
    ),

    source: 'test-provider',
    fetchedAt:
      '2026-01-31T10:00:00.000Z',
  });

  it('should calculate absolute and percentage return', () => {
    const result =
      service.calculate(
        createSnapshot([
          100,
          105,
          110,
        ]),
        [2],
      );

    expect(
      result.returns.absoluteChange,
    ).toBe(10);

    expect(
      result.returns.percentageChange,
    ).toBe(10);

    expect(
      result.returns.logReturn,
    ).toBeGreaterThan(0);
  });

  it('should calculate SMA', () => {
    const result =
      service.calculate(
        createSnapshot([
          100,
          110,
          120,
          130,
          140,
        ]),
        [3],
      );

    expect(
      result.trend.sma[3],
    ).toBe(130);
  });

  it('should calculate EMA', () => {
    const result =
      service.calculate(
        createSnapshot([
          100,
          110,
          120,
          130,
          140,
        ]),
        [3],
      );

    expect(
      result.trend.ema[3],
    ).not.toBeNull();

    expect(
      result.trend.ema[3]!,
    ).toBeGreaterThan(120);
  });

  it('should calculate WMA', () => {
    const result =
      service.calculate(
        createSnapshot([
          100,
          110,
          120,
        ]),
        [3],
      );

    expect(
      result.trend.wma[3],
    ).toBe(
      (100 * 1 +
        110 * 2 +
        120 * 3) /
        6,
    );
  });

  it('should calculate VWAP', () => {
    const result =
      service.calculate(
        createSnapshot([
          100,
          110,
          120,
        ]),
        [2],
      );

    expect(
      result.trend.vwap,
    ).toBeGreaterThan(0);
  });

  it('should return null when insufficient candles exist', () => {
    const result =
      service.calculate(
        createSnapshot([
          100,
          110,
        ]),
        [5],
      );

    expect(
      result.trend.sma[5],
    ).toBeNull();

    expect(
      result.trend.ema[5],
    ).toBeNull();

    expect(
      result.trend.wma[5],
    ).toBeNull();
  });
});
