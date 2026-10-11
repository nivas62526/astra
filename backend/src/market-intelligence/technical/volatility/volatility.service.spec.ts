import { MarketSnapshot } from '../../domain/market.types';
import { VolatilityService } from './volatility.service';

describe('VolatilityService', () => {
  let service: VolatilityService;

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
    service = new VolatilityService();
  });

  it('should calculate ATR', () => {
    const result = service.calculate(
      createSnapshot([
        100, 102, 101, 105, 107, 106,
      ]),
      {
        atrPeriod: 3,
      },
    );

    expect(result.atr.value).not.toBeNull();
    expect(result.atr.value).toBeGreaterThan(0);
    expect(result.atr.trueRange).toBeGreaterThan(0);
  });

  it('should calculate Bollinger Bands', () => {
    const result = service.calculate(
      createSnapshot([
        100, 102, 101, 105, 107,
        106, 110, 108, 111, 115,
      ]),
      {
        bollingerPeriod: 5,
      },
    );

    expect(result.bollinger.middle).not.toBeNull();
    expect(result.bollinger.upper).not.toBeNull();
    expect(result.bollinger.lower).not.toBeNull();
    expect(
      result.bollinger.upper!,
    ).toBeGreaterThan(
      result.bollinger.middle!,
    );
    expect(
      result.bollinger.middle!,
    ).toBeGreaterThan(
      result.bollinger.lower!,
    );
  });

  it('should calculate Bollinger %B and bandwidth', () => {
    const result = service.calculate(
      createSnapshot([
        100, 102, 101, 105, 107,
        106, 110, 108, 111, 115,
      ]),
      {
        bollingerPeriod: 5,
      },
    );

    expect(
      result.bollinger.percentB,
    ).not.toBeNull();

    expect(
      result.bollinger.bandwidth,
    ).not.toBeNull();

    expect(
      result.bollinger.bandwidth!,
    ).toBeGreaterThan(0);
  });

  it('should calculate historical volatility', () => {
    const result = service.calculate(
      createSnapshot([
        100, 102, 101, 105, 107,
        106, 110, 108, 111, 115,
        113, 118,
      ]),
      {
        historicalVolatilityPeriod: 5,
      },
    );

    expect(
      result.historical.value,
    ).not.toBeNull();

    expect(
      result.historical.value!,
    ).toBeGreaterThan(0);

    expect(
      result.historical.annualized,
    ).toBe(true);
  });

  it('should support non-annualized historical volatility', () => {
    const result = service.calculate(
      createSnapshot([
        100, 102, 101, 105, 107,
        106, 110, 108, 111, 115,
      ]),
      {
        historicalVolatilityPeriod: 5,
        annualizeHistoricalVolatility: false,
      },
    );

    expect(
      result.historical.value,
    ).not.toBeNull();

    expect(
      result.historical.annualized,
    ).toBe(false);
  });

  it('should return null values when insufficient data exists', () => {
    const result = service.calculate(
      createSnapshot([100, 101, 102]),
    );

    expect(result.atr.value).toBeNull();
    expect(
      result.bollinger.middle,
    ).toBeNull();
    expect(
      result.historical.value,
    ).toBeNull();
  });

  it('should handle flat prices without invalid numerical values', () => {
    const result = service.calculate(
      createSnapshot(
        Array.from(
          { length: 25 },
          () => 100,
        ),
      ),
    );

    expect(result.atr.value).toBe(4);
    expect(result.bollinger.middle).toBe(100);
    expect(result.bollinger.upper).toBe(100);
    expect(result.bollinger.lower).toBe(100);
    expect(result.bollinger.percentB).toBe(0.5);
    expect(result.bollinger.bandwidth).toBe(0);
    expect(result.historical.value).toBe(0);
  });

  it('should reject invalid periods', () => {
    expect(() =>
      service.calculate(
        createSnapshot([100, 101, 102]),
        {
          atrPeriod: 0,
        },
      ),
    ).toThrow(
      'Volatility indicator periods must be positive integers.',
    );
  });

  it('should reject invalid Bollinger standard deviation', () => {
    expect(() =>
      service.calculate(
        createSnapshot([100, 101, 102]),
        {
          bollingerStandardDeviations: 0,
        },
      ),
    ).toThrow(
      'Bollinger standard deviations must be greater than zero.',
    );
  });
});
