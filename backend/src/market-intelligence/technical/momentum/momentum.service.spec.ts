import { MarketSnapshot } from '../../domain/market.types';
import { MomentumService } from './momentum.service';

describe('MomentumService', () => {
  let service: MomentumService;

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
    service = new MomentumService();
  });

  it('should calculate RSI', () => {
    const closes = Array.from(
      { length: 16 },
      (_, index) => 100 + index,
    );

    const result = service.calculate(
      createSnapshot(closes),
    );

    expect(result.rsi.value).toBe(100);
    expect(result.rsi.zone).toBe('OVERBOUGHT');
    expect(result.rsi.direction).toBe('BULLISH');
  });

  it('should calculate stochastic oscillator', () => {
    const closes = Array.from(
      { length: 16 },
      (_, index) => 100 + index,
    );

    const result = service.calculate(
      createSnapshot(closes),
    );

    expect(result.stochastic.k).not.toBeNull();
    expect(result.stochastic.d).not.toBeNull();
    expect(result.stochastic.k).toBeGreaterThanOrEqual(0);
    expect(result.stochastic.k).toBeLessThanOrEqual(100);
  });

  it('should calculate Williams %R', () => {
    const closes = Array.from(
      { length: 16 },
      (_, index) => 100 + index,
    );

    const result = service.calculate(
      createSnapshot(closes),
    );

    expect(result.williamsR.value).not.toBeNull();
    expect(result.williamsR.value).toBeGreaterThanOrEqual(-100);
    expect(result.williamsR.value).toBeLessThanOrEqual(0);
  });

  it('should calculate ROC and momentum', () => {
    const result = service.calculate(
      createSnapshot([
        100,
        101,
        102,
        103,
        104,
        105,
        106,
        107,
        108,
        109,
        110,
        111,
        112,
      ]),
      {
        rocPeriod: 10,
        momentumPeriod: 10,
      },
    );

    expect(result.roc.value).toBeCloseTo(
      ((112 - 102) / 102) * 100,
      8,
    );

    expect(result.roc.direction).toBe(
      'BULLISH',
    );

    expect(result.momentum.value).toBe(10);

    expect(
      result.momentum.direction,
    ).toBe('BULLISH');
  });

  it('should calculate CCI', () => {
    const closes = Array.from(
      { length: 21 },
      (_, index) => 100 + index,
    );

    const result = service.calculate(
      createSnapshot(closes),
    );

    expect(result.cci.value).not.toBeNull();
    expect(result.cci.value).toBeGreaterThan(0);
    expect(result.cci.zone).toBe(
      'OVERBOUGHT',
    );
  });

  it('should return null values when insufficient data exists', () => {
    const result = service.calculate(
      createSnapshot([100, 101, 102]),
    );

    expect(result.rsi.value).toBeNull();
    expect(result.stochastic.k).toBeNull();
    expect(result.williamsR.value).toBeNull();
    expect(result.roc.value).toBeNull();
    expect(result.cci.value).toBeNull();
    expect(result.momentum.value).toBeNull();
  });

  it('should reject invalid indicator periods', () => {
    expect(() =>
      service.calculate(
        createSnapshot([100, 101, 102]),
        {
          rsiPeriod: 0,
        },
      ),
    ).toThrow(
      'Momentum indicator periods must be positive integers.',
    );
  });
});
