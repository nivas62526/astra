import { PriceTrendService } from './price-trend.service';
import { MarketSnapshot } from '../../domain/market.types';

describe('PriceTrendService', () => {
  let service: PriceTrendService;

  const createSnapshot = (
    closes: number[],
  ): MarketSnapshot => ({
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'TEST_EXCHANGE',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    candles: closes.map((close, index) => ({
      timestamp: `2026-01-${String(index + 1).padStart(2, '0')}T09:15:00.000Z`,
      open: close - 1,
      high: close + 2,
      low: close - 2,
      close,
      volume: 1000 + index * 100,
    })),
    source: 'TEST',
    fetchedAt: '2026-01-01T00:00:00.000Z',
  });

  beforeEach(() => {
    service = new PriceTrendService();
  });

  it('should calculate absolute and percentage return', () => {
    const result = service.calculate(
      createSnapshot([100, 110, 120]),
      [2],
    );

    expect(result.returns.absoluteChange).toBe(20);
    expect(result.returns.percentageChange).toBe(20);
    expect(result.returns.logReturn).toBeCloseTo(
      Math.log(1.2),
      8,
    );
  });

  it('should calculate SMA', () => {
    const result = service.calculate(
      createSnapshot([100, 110, 120]),
      [3],
    );

    expect(result.trend.sma[3]).toBe(110);
  });

  it('should calculate EMA', () => {
    const result = service.calculate(
      createSnapshot([100, 110, 120]),
      [3],
    );

    expect(result.trend.ema[3]).toBe(110);
  });

  it('should calculate WMA', () => {
    const result = service.calculate(
      createSnapshot([100, 110, 120]),
      [3],
    );

    expect(result.trend.wma[3]).toBeCloseTo(
      (100 * 1 + 110 * 2 + 120 * 3) / 6,
      8,
    );
  });

  it('should calculate VWAP', () => {
    const result = service.calculate(
      createSnapshot([100, 110, 120]),
      [2],
    );

    expect(result.trend.vwap).not.toBeNull();
    expect(result.trend.vwap).toBeGreaterThan(0);
  });

  it('should return null when insufficient candles exist', () => {
    const result = service.calculate(
      createSnapshot([100, 110]),
      [5],
    );

    expect(result.trend.sma[5]).toBeNull();
    expect(result.trend.ema[5]).toBeNull();
    expect(result.trend.wma[5]).toBeNull();
  });
});
