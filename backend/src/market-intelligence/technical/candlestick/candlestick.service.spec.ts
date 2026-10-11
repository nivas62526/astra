import { MarketCandle, MarketSnapshot } from '../../domain/market.types';
import { CandlestickService } from './candlestick.service';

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

const snapshot = (candles: MarketCandle[]): MarketSnapshot => ({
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

const ts = (index: number) =>
  new Date(Date.UTC(2026, 8, 30, 10, index, 0)).toISOString();

describe('CandlestickService - 005G', () => {
  let service: CandlestickService;

  beforeEach(() => {
    service = new CandlestickService();
  });

  it('calculates candle anatomy from the canonical MarketCandle', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 110, 95, 108)]),
    );

    expect(result.status).toBe('ANALYZED');
    expect(result.anatomy).toMatchObject({
      range: 15,
      body: 8,
      upperWick: 2,
      lowerWick: 5,
      direction: 'BULLISH',
    });
    expect(result.anatomy?.bodyPercent).toBeCloseTo(53.33333333, 6);
  });

  it('returns insufficient data for an empty snapshot', () => {
    const result = service.analyze(snapshot([]));

    expect(result.status).toBe('INSUFFICIENT_DATA');
    expect(result.confidence).toBe(0);
    expect(result.patterns).toEqual([]);
  });

  it('rejects an invalid OHLC candle', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 95, 90, 94)]),
    );

    expect(result.status).toBe('INVALID_DATA');
    expect(result.anatomy).toBeNull();
  });

  it('detects DOJI', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 110, 90, 100.5)]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('DOJI');
    expect(result.direction).toBe('NEUTRAL');
    expect(result.relevance).toBe('INDECISION');
  });

  it('detects MARUBOZU', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 111, 99, 110.5)]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('MARUBOZU');
    expect(result.direction).toBe('BULLISH');
  });

  it('detects HAMMER after a short-term downtrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 108, 108),
        candle(ts(1), 108, 109, 104, 105),
        candle(ts(2), 100, 101.5, 90, 101),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('HAMMER');
  });

  it('detects INVERTED_HAMMER after a short-term downtrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 108, 108),
        candle(ts(1), 108, 109, 104, 105),
        candle(ts(2), 100, 115, 99, 101),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('INVERTED_HAMMER');
  });

  it('detects SHOOTING_STAR after a short-term uptrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 102, 99, 101),
        candle(ts(1), 101, 104, 100, 103),
        candle(ts(2), 110, 125, 109, 111),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('SHOOTING_STAR');
  });

  it('detects HANGING_MAN after a short-term uptrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 102, 99, 101),
        candle(ts(1), 101, 104, 100, 103),
        candle(ts(2), 110, 111.5, 95, 111),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('HANGING_MAN');
  });

  it('detects BULLISH_ENGULFING', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 105, 106, 98, 100),
        candle(ts(1), 99, 111, 98, 110),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BULLISH_ENGULFING');
    expect(result.direction).toBe('BULLISH');
  });

  it('detects BEARISH_ENGULFING', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 107, 99, 105),
        candle(ts(1), 106, 107, 94, 95),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BEARISH_ENGULFING');
    expect(result.direction).toBe('BEARISH');
  });

  it('detects BULLISH_HARAMI', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 98, 100),
        candle(ts(1), 102, 106, 101, 105),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BULLISH_HARAMI');
  });

  it('detects BEARISH_HARAMI', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 112, 98, 110),
        candle(ts(1), 108, 109, 103, 105),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BEARISH_HARAMI');
  });

  it('detects PIERCING', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 111, 99, 100),
        candle(ts(1), 99, 106, 98, 106),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('PIERCING');
  });

  it('detects DARK_CLOUD_COVER', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 111, 99, 110),
        candle(ts(1), 111, 112, 104, 104.5),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('DARK_CLOUD_COVER');
  });

  it('detects MORNING_STAR', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 111, 98, 100),
        candle(ts(1), 98, 101, 96, 99),
        candle(ts(2), 100, 110, 99, 108),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('MORNING_STAR');
  });

  it('detects EVENING_STAR', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 112, 99, 110),
        candle(ts(1), 112, 114, 110, 113),
        candle(ts(2), 111, 112, 100, 102),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('EVENING_STAR');
  });

  it('detects THREE_WHITE_SOLDIERS', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 106, 99, 105),
        candle(ts(1), 104, 111, 103, 110),
        candle(ts(2), 109, 116, 108, 115),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('THREE_WHITE_SOLDIERS');
  });

  it('detects THREE_BLACK_CROWS', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 111, 104, 105),
        candle(ts(1), 106, 107, 99, 100),
        candle(ts(2), 101, 102, 94, 95),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('THREE_BLACK_CROWS');
  });

  it('supports analyzing a historical candle index', () => {
    const result = service.analyzeAt({
      snapshot: snapshot([
        candle(ts(0), 100, 101, 99, 100),
        candle(ts(1), 105, 112, 104, 111),
      ]),
      candleIndex: 0,
    });

    expect(result.timestamp).toBe(ts(0));
    expect(result.anatomy?.open).toBe(100);
  });

  it('selects the strongest detected pattern deterministically', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 98, 100),
        candle(ts(1), 102, 106, 101, 105),
        candle(ts(2), 104, 115, 103, 114),
      ]),
    );

    expect(result.strongestPattern).not.toBeNull();
    expect(result.confidence).toBe(result.strongestPattern?.confidence);
    expect(result.confidence).toBeGreaterThanOrEqual(0);
    expect(result.confidence).toBeLessThanOrEqual(100);
  });
});

