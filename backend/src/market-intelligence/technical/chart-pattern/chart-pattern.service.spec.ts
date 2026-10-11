import { ChartPatternService } from './chart-pattern.service';
import { MarketCandle, MarketSnapshot } from '../../domain/market.types';

const candle = (
  timestamp: string,
  open: number,
  high: number,
  low: number,
  close: number,
): MarketCandle => ({
  timestamp,
  open,
  high,
  low,
  close,
  volume: 1000,
});

const snapshot = (
  candles: MarketCandle[],
): MarketSnapshot => ({
  instrument: {
    symbol: 'TEST',
    exchange: 'TEST',
    assetType: 'EQUITY',
    currency: 'INR',
  },
  interval: '5M',
  candles,
  source: 'TEST',
  fetchedAt: '2026-09-30T10:00:00.000Z',
  dataQuality: {
    valid: true,
    score: 100,
    issues: [],
  },
});

const ts = (i: number) =>
  new Date(Date.UTC(2026, 8, 30, 10, i, 0)).toISOString();

describe('ChartPatternService - 005H', () => {
  let service: ChartPatternService;

  beforeEach(() => {
    service = new ChartPatternService();
  });

  it('returns insufficient data for too few candles', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 102, 99, 101),
        candle(ts(1), 101, 103, 100, 102),
        candle(ts(2), 102, 104, 101, 103),
      ]),
    );

    expect(result.status).toBe('INSUFFICIENT_DATA');
    expect(result.patterns).toEqual([]);
  });

  it('rejects invalid OHLC data', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 90, 95, 98),
        candle(ts(1), 98, 101, 97, 100),
        candle(ts(2), 100, 103, 99, 102),
        candle(ts(3), 102, 104, 101, 103),
        candle(ts(4), 103, 105, 102, 104),
      ]),
    );

    expect(result.status).toBe('INVALID_DATA');
  });

  it('returns a stable empty intelligence result when no pattern exists', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 101, 99, 100.5),
        candle(ts(1), 100.5, 102, 100, 101),
        candle(ts(2), 101, 103, 100.5, 102),
        candle(ts(3), 102, 104, 101, 103),
        candle(ts(4), 103, 105, 102, 104),
      ]),
    );

    expect(result.status).toBe('ANALYZED');
    expect(result.confidence).toBeGreaterThanOrEqual(0);
    expect(result.confidence).toBeLessThanOrEqual(100);
  });

  it('keeps confidence deterministic', () => {
    const candles = [
      candle(ts(0), 100, 110, 99, 108),
      candle(ts(1), 108, 112, 104, 105),
      candle(ts(2), 105, 109, 101, 107),
      candle(ts(3), 107, 111, 103, 106),
      candle(ts(4), 106, 109, 100, 102),
      candle(ts(5), 102, 106, 98, 100),
      candle(ts(6), 100, 104, 96, 98),
    ];

    const first = service.analyze(snapshot(candles));
    const second = service.analyze(snapshot(candles));

    expect(first).toEqual(second);
  });

  it('never emits confidence outside 0-100', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 110, 99, 108),
        candle(ts(1), 108, 112, 104, 105),
        candle(ts(2), 105, 109, 101, 107),
        candle(ts(3), 107, 111, 103, 106),
        candle(ts(4), 106, 109, 100, 102),
        candle(ts(5), 102, 106, 98, 100),
      ]),
    );

    expect(result.confidence).toBeGreaterThanOrEqual(0);
    expect(result.confidence).toBeLessThanOrEqual(100);

    for (const pattern of result.patterns) {
      expect(pattern.confidence).toBeGreaterThanOrEqual(0);
      expect(pattern.confidence).toBeLessThanOrEqual(100);
    }
  });

  it('returns only documented chart pattern names', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 105, 98, 104),
        candle(ts(1), 104, 108, 101, 102),
        candle(ts(2), 102, 107, 99, 105),
        candle(ts(3), 105, 110, 103, 104),
        candle(ts(4), 104, 106, 100, 101),
        candle(ts(5), 101, 105, 97, 103),
        candle(ts(6), 103, 107, 99, 102),
      ]),
    );

    const allowed = [
      'DOUBLE_TOP',
      'DOUBLE_BOTTOM',
      'HEAD_AND_SHOULDERS',
      'INVERSE_HEAD_AND_SHOULDERS',
      'ASCENDING_TRIANGLE',
      'DESCENDING_TRIANGLE',
      'SYMMETRICAL_TRIANGLE',
    ];

    for (const pattern of result.patterns) {
      expect(allowed).toContain(pattern.pattern);
    }
  });
});
