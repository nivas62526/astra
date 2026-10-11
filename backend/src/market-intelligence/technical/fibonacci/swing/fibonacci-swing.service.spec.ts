import { FibonacciSwingService } from './fibonacci-swing.service';

import { MarketSnapshot } from '../../../domain/market.types';

function createSnapshot(
  highs: number[],
  lows: number[],
  closes: number[] = highs.map(
    (high, index) =>
      (high + lows[index]) / 2,
  ),
): MarketSnapshot {
  return {
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'TEST',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    source: 'TEST',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    candles: closes.map(
      (close, index) => ({
        timestamp:
          `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
        open: close,
        high: highs[index],
        low: lows[index],
        close,
        volume: 1000,
      }),
    ),
  };
}

describe(
  'FibonacciSwingService',
  () => {
    let service: FibonacciSwingService;

    beforeEach(() => {
      service = new FibonacciSwingService();
    });

    it('detects confirmed swing highs and lows', () => {
      const result = service.analyze(
        createSnapshot(
          [101, 102, 110, 103, 104, 108, 105],
          [99, 98, 100, 97, 101, 99, 102],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(
        result.swingHighs.some(
          (point) => point.price === 110,
        ),
      ).toBe(true);

      expect(
        result.swingLows.some(
          (point) => point.price === 97,
        ),
      ).toBe(true);
    });

    it('selects a primary bullish swing pair', () => {
      const result = service.analyze(
        createSnapshot(
          [101, 102, 110, 103, 104, 108, 115, 111],
          [99, 98, 100, 97, 101, 99, 105, 107],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(result.primaryPair).not.toBeNull();
      expect(
        result.primaryPair!.direction,
      ).toBe('BULLISH');
      expect(
        result.primaryPair!.low.index,
      ).toBeLessThan(
        result.primaryPair!.high.index,
      );
    });

    it('returns insufficient confidence for short history', () => {
      const result = service.analyze(
        createSnapshot(
          [101, 102],
          [99, 98],
        ),
      );

      expect(result.primaryPair).toBeNull();
      expect(result.confidence).toBe(20);
    });

    it('returns no primary pair when one side is missing', () => {
      const result = service.analyze(
        createSnapshot(
          [100, 110, 105],
          [99, 100, 101],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(result.primaryPair).toBeNull();
    });

    it('rejects invalid options', () => {
      expect(() =>
        service.analyze(
          createSnapshot(
            [101, 110, 105],
            [99, 100, 101],
          ),
          { leftBars: 0 },
        ),
      ).toThrow(
        'leftBars must be a positive integer',
      );

      expect(() =>
        service.analyze(
          createSnapshot(
            [101, 110, 105],
            [99, 100, 101],
          ),
          { minStrength: 101 },
        ),
      ).toThrow(
        'minStrength must be between 0 and 100',
      );
    });

    it('is deterministic for identical input', () => {
      const snapshot = createSnapshot(
        [101, 102, 110, 103, 104, 108, 115, 111],
        [99, 98, 100, 97, 101, 99, 105, 107],
      );

      const first = service.analyze(
        snapshot,
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      const second = service.analyze(
        snapshot,
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(second).toEqual(first);
    });

    it('does not use an unconfirmed edge candle as a swing', () => {
      const result = service.analyze(
        createSnapshot(
          [120, 100, 101, 102],
          [118, 99, 100, 101],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(
        result.swingHighs.some(
          (point) => point.index === 0,
        ),
      ).toBe(false);
    });
  },
);
