import { MarketSnapshot } from '../../domain/market.types';

import {
  FibonacciSwingAnalysis,
  FibonacciSwingPoint,
} from '../fibonacci/swing/fibonacci-swing.types';

import { FibonacciSwingService } from '../fibonacci/swing/fibonacci-swing.service';

import { MarketStructureService } from './market-structure.service';

describe('MarketStructureService - 005I', () => {
  let service: MarketStructureService;
  let fibonacciSwingService: FibonacciSwingService;

  const snapshot = (
    closeValues: number[],
  ): MarketSnapshot => ({
    instrument: {
      symbol: 'TEST',
      exchange: 'TEST',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    candles: closeValues.map(
      (close, index) => ({
        timestamp: `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
        open: close,
        high: close + 2,
        low: close - 2,
        close,
        volume: 1000,
      }),
    ),
    source: 'TEST',
    fetchedAt: '2026-01-10T00:00:00.000Z',
  });

  const swing = (
    index: number,
    price: number,
    type: FibonacciSwingPoint['type'],
  ): FibonacciSwingPoint => ({
    index,
    timestamp: `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
    price,
    type,
    strength: 80,
    leftBars: 2,
    rightBars: 2,
    confirmed: true,
  });

  const fibonacciResult = (
    swingHighs: FibonacciSwingPoint[],
    swingLows: FibonacciSwingPoint[],
    confidence = 80,
  ): FibonacciSwingAnalysis => ({
    swingHighs,
    swingLows,
    primaryPair: null,
    currentPrice: null,
    confidence,
  });

  beforeEach(() => {
    fibonacciSwingService = new FibonacciSwingService();

    service = new MarketStructureService(
      fibonacciSwingService,
    );
  });

  it('returns insufficient data when no candles are supplied', () => {
    const result = service.analyze(
      snapshot([]),
    );

    expect(result.status).toBe(
      'INSUFFICIENT_DATA',
    );
    expect(result.bias).toBe('RANGE');
    expect(result.confidence).toBe(0);
  });

  it('rejects invalid OHLCV data', () => {
    const invalid = snapshot([100]);

    invalid.candles[0].high = 90;

    const result = service.analyze(
      invalid,
    );

    expect(result.status).toBe(
      'INVALID_DATA',
    );
    expect(result.bias).toBe('RANGE');
    expect(result.confidence).toBe(0);
  });

  it('classifies higher highs and higher lows as bullish structure', () => {
    const high1 = swing(
      2,
      100,
      'SWING_HIGH',
    );

    const high2 = swing(
      4,
      110,
      'SWING_HIGH',
    );

    const low1 = swing(
      3,
      90,
      'SWING_LOW',
    );

    const low2 = swing(
      5,
      95,
      'SWING_LOW',
    );

    jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [high1, high2],
          [low1, low2],
        ),
      );

    const result = service.analyze(
      snapshot([100, 98, 100, 92, 110, 96]),
    );

    expect(result.status).toBe(
      'ANALYZED',
    );

    expect(result.bias).toBe(
      'BULLISH',
    );

    expect(
      result.higherHighs.map(
        (point) => point.label,
      ),
    ).toEqual(['HH']);

    expect(
      result.higherLows.map(
        (point) => point.label,
      ),
    ).toEqual(['HL']);

    expect(result.lowerHighs).toEqual([]);
    expect(result.lowerLows).toEqual([]);
  });

  it('classifies lower highs and lower lows as bearish structure', () => {
    const high1 = swing(
      2,
      110,
      'SWING_HIGH',
    );

    const high2 = swing(
      4,
      100,
      'SWING_HIGH',
    );

    const low1 = swing(
      3,
      90,
      'SWING_LOW',
    );

    const low2 = swing(
      5,
      80,
      'SWING_LOW',
    );

    jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [high1, high2],
          [low1, low2],
        ),
      );

    const result = service.analyze(
      snapshot([100, 108, 110, 92, 100, 80]),
    );

    expect(result.status).toBe(
      'ANALYZED',
    );

    expect(result.bias).toBe(
      'BEARISH',
    );

    expect(
      result.lowerHighs.map(
        (point) => point.label,
      ),
    ).toEqual(['LH']);

    expect(
      result.lowerLows.map(
        (point) => point.label,
      ),
    ).toEqual(['LL']);

    expect(result.higherHighs).toEqual([]);
    expect(result.higherLows).toEqual([]);
  });

  it('skips equal-price swings instead of falsely creating structure', () => {
    const high1 = swing(
      1,
      100,
      'SWING_HIGH',
    );

    const high2 = swing(
      3,
      100,
      'SWING_HIGH',
    );

    const high3 = swing(
      5,
      110,
      'SWING_HIGH',
    );

    const low1 = swing(
      2,
      90,
      'SWING_LOW',
    );

    const low2 = swing(
      4,
      90,
      'SWING_LOW',
    );

    const low3 = swing(
      6,
      95,
      'SWING_LOW',
    );

    jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [high1, high2, high3],
          [low1, low2, low3],
        ),
      );

    const result = service.analyze(
      snapshot([
        100,
        100,
        90,
        100,
        90,
        110,
        95,
      ]),
    );

    expect(
      result.higherHighs.map(
        (point) => point.label,
      ),
    ).toEqual(['HH']);

    expect(
      result.higherLows.map(
        (point) => point.label,
      ),
    ).toEqual(['HL']);
  });

  it('detects bullish BOS when price crosses above the latest HH', () => {
    const high1 = swing(
      2,
      100,
      'SWING_HIGH',
    );

    const high2 = swing(
      4,
      110,
      'SWING_HIGH',
    );

    const low1 = swing(
      3,
      90,
      'SWING_LOW',
    );

    const low2 = swing(
      5,
      95,
      'SWING_LOW',
    );

    jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [high1, high2],
          [low1, low2],
        ),
      );

    const result = service.analyze(
      snapshot([
        100,
        98,
        100,
        92,
        110,
        109,
        115,
      ]),
    );

    expect(result.bias).toBe(
      'BULLISH',
    );

    expect(result.events).toHaveLength(1);

    expect(
      result.latestEvent?.type,
    ).toBe('BOS');

    expect(
      result.latestEvent?.direction,
    ).toBe('BULLISH');

    expect(
      result.latestEvent?.referenceSwing.label,
    ).toBe('HH');
  });

  it('detects bearish CHoCH when bullish structure breaks below the latest HL', () => {
    const high1 = swing(
      2,
      100,
      'SWING_HIGH',
    );

    const high2 = swing(
      4,
      110,
      'SWING_HIGH',
    );

    const low1 = swing(
      3,
      90,
      'SWING_LOW',
    );

    const low2 = swing(
      5,
      95,
      'SWING_LOW',
    );

    jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [high1, high2],
          [low1, low2],
        ),
      );

    const result = service.analyze(
      snapshot([
        100,
        98,
        100,
        92,
        110,
        96,
        85,
      ]),
    );

    expect(result.bias).toBe(
      'BULLISH',
    );

    expect(result.events).toHaveLength(1);

    expect(
      result.latestEvent?.type,
    ).toBe('CHoCH');

    expect(
      result.latestEvent?.direction,
    ).toBe('BEARISH');

    expect(
      result.latestEvent?.referenceSwing.label,
    ).toBe('HL');
  });

  it('does not repeatedly emit a crossing event when price was already beyond the level', () => {
    const high1 = swing(
      2,
      100,
      'SWING_HIGH',
    );

    const high2 = swing(
      4,
      110,
      'SWING_HIGH',
    );

    const low1 = swing(
      3,
      90,
      'SWING_LOW',
    );

    const low2 = swing(
      5,
      95,
      'SWING_LOW',
    );

    jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [high1, high2],
          [low1, low2],
        ),
      );

    const result = service.analyze(
      snapshot([
        100,
        98,
        100,
        92,
        110,
        116,
        118,
      ]),
    );

    expect(result.events).toEqual([]);
    expect(result.latestEvent).toBeNull();
  });

  it('keeps confidence deterministic and within 0-100', () => {
    const high1 = swing(
      2,
      100,
      'SWING_HIGH',
    );

    const high2 = swing(
      4,
      110,
      'SWING_HIGH',
    );

    const low1 = swing(
      3,
      90,
      'SWING_LOW',
    );

    const low2 = swing(
      5,
      95,
      'SWING_LOW',
    );

    jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [high1, high2],
          [low1, low2],
          80,
        ),
      );

    const first = service.analyze(
      snapshot([100, 98, 100, 92, 110, 96]),
    );

    const second = service.analyze(
      snapshot([100, 98, 100, 92, 110, 96]),
    );

    expect(first.confidence).toBe(
      second.confidence,
    );

    expect(first.confidence).toBeGreaterThanOrEqual(
      0,
    );

    expect(first.confidence).toBeLessThanOrEqual(
      100,
    );
  });

  it('uses the existing Fibonacci Swing Engine rather than creating independent swing detection', () => {
    const analyzeSpy = jest
      .spyOn(
        fibonacciSwingService,
        'analyze',
      )
      .mockReturnValue(
        fibonacciResult(
          [
            swing(
              2,
              100,
              'SWING_HIGH',
            ),
            swing(
              4,
              110,
              'SWING_HIGH',
            ),
          ],
          [
            swing(
              3,
              90,
              'SWING_LOW',
            ),
            swing(
              5,
              95,
              'SWING_LOW',
            ),
          ],
        ),
      );

    service.analyze(
      snapshot([100, 98, 100, 92, 110, 96]),
    );

    expect(
      analyzeSpy,
    ).toHaveBeenCalledTimes(1);

    expect(
      analyzeSpy.mock.calls[0][1],
    ).toEqual({
      leftBars: 2,
      rightBars: 2,
      minStrength: 40,
      maxPointsPerSide: 20,
    });
  });
});
