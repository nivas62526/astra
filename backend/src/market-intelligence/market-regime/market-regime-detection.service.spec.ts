import { MarketRegimeDetectionService } from './market-regime-detection.service';

describe('MarketRegimeDetectionService', () => {
  let service: MarketRegimeDetectionService;

  beforeEach(() => {
    service = new MarketRegimeDetectionService();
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
    candles: closes.map((close, index) => ({
      timestamp: `2026-01-${String(index + 1).padStart(2, '0')}T10:00:00.000Z`,
      open: close,
      high: close * 1.005,
      low: close * 0.995,
      close,
      volume: 1000,
    })),
    source: 'test-provider',
    fetchedAt: '2026-01-31T10:00:00.000Z',
  });

  it('should detect a bullish trend', () => {
    const result = service.detect(
      createSnapshot([
        100,
        101,
        102,
        104,
        106,
        108,
        110,
        112,
        114,
        116,
      ]),
    );

    expect(result.trend).toBe('BULLISH');
    expect(result.regime).toBe('BULLISH_TREND');
    expect(result.confidence).toBeGreaterThan(0);
  });

  it('should detect a bearish trend', () => {
    const result = service.detect(
      createSnapshot([
        120,
        118,
        116,
        114,
        112,
        110,
        108,
        106,
        104,
        100,
      ]),
    );

    expect(result.trend).toBe('BEARISH');
    expect(result.regime).toBe('BEARISH_TREND');
  });

  it('should detect a neutral range', () => {
    const result = service.detect(
      createSnapshot([
        100,
        100.2,
        99.8,
        100.1,
        99.9,
        100.15,
        99.85,
        100.05,
        99.95,
        100,
      ]),
    );

    expect(result.trend).toBe('NEUTRAL');
    expect(result.volatility).toBe('LOW');
    expect(result.regime).toBe('LOW_VOLATILITY_RANGE');
  });

  it('should return insufficient confidence for very small datasets', () => {
    const result = service.detect(
      createSnapshot([100, 101]),
    );

    expect(result.confidence).toBe(20);
    expect(result.evidence.candleCount).toBe(2);
  });

  it('should expose numerical evidence used by the detector', () => {
    const result = service.detect(
      createSnapshot([
        100,
        101,
        103,
        105,
        107,
        110,
      ]),
    );

    expect(
      result.evidence.returnPercentage,
    ).toBeGreaterThan(0);

    expect(
      result.evidence.volatilityPercentage,
    ).toBeGreaterThanOrEqual(0);

    expect(
      result.evidence.priceRangePercentage,
    ).toBeGreaterThan(0);

    expect(result.evidence.candleCount).toBe(6);
  });
});
