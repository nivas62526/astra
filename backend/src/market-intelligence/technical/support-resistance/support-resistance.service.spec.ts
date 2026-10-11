import {
  SupportResistanceService,
} from './support-resistance.service';

import {
  MarketSnapshot,
} from '../../domain/market.types';

function createSnapshot(
  closes: number[],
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
    fetchedAt:
      '2026-01-01T00:00:00.000Z',
    candles: closes.map(
      (close, index) => ({
        timestamp:
          `2026-01-${String(
            index + 1,
          ).padStart(2, '0')}T00:00:00.000Z`,
        open: close,
        high: close + 1,
        low: close - 1,
        close,
        volume: 1000,
      }),
    ),
  };
}

describe(
  'SupportResistanceService',
  () => {
    let service: SupportResistanceService;

    beforeEach(() => {
      service =
        new SupportResistanceService();
    });

    it(
      'returns an empty result for empty data',
      () => {
        const snapshot =
          createSnapshot([]);

        const result =
          service.calculate(
            snapshot,
          );

        expect(
          result.currentPrice,
        ).toBeNull();

        expect(
          result.levels,
        ).toHaveLength(0);

        expect(
          result.confidence,
        ).toBe(0);
      },
    );

    it(
      'detects swing support and resistance',
      () => {
        const snapshot =
          createSnapshot([
            10,
            12,
            15,
            12,
            10,
            13,
            16,
            13,
            11,
            14,
          ]);

        const result =
          service.calculate(
            snapshot,
            {
              swingWindow: 1,
            },
          );

        expect(
          result.supportLevels.length,
        ).toBeGreaterThan(0);

        expect(
          result.resistanceLevels.length,
        ).toBeGreaterThan(0);
      },
    );

    it(
      'calculates classic pivot levels',
      () => {
        const snapshot =
          createSnapshot([
            100,
            105,
            110,
          ]);

        const result =
          service.calculate(
            snapshot,
          );

        expect(
          result.pivots,
        ).not.toBeNull();

        expect(
          result.pivots!.pivot,
        ).toBeCloseTo(
          105,
          8,
        );

        expect(
          result.pivots!.resistance1,
        ).toBeCloseTo(
          106,
          8,
        );

        expect(
          result.pivots!.support1,
        ).toBeCloseTo(
          104,
          8,
        );
      },
    );

    it(
      'creates support and resistance zones',
      () => {
        const snapshot =
          createSnapshot([
            10,
            12,
            15,
            12,
            10,
            13,
            16,
            13,
            11,
            14,
          ]);

        const result =
          service.calculate(
            snapshot,
            {
              swingWindow: 1,
            },
          );

        expect(
          result.zones.length,
        ).toBeGreaterThan(0);

        for (
          const zone of result.zones
        ) {
          expect(
            zone.lower,
          ).toBeLessThan(
            zone.upper,
          );

          expect(
            zone.center,
          ).toBeGreaterThanOrEqual(
            zone.lower,
          );

          expect(
            zone.center,
          ).toBeLessThanOrEqual(
            zone.upper,
          );
        }
      },
    );

    it(
      'detects a confirmed resistance breakout',
      () => {
        const snapshot =
          createSnapshot([
            10,
            12,
            10,
            12,
            10,
            12,
            10,
            13,
          ]);

        const result =
          service.calculate(
            snapshot,
            {
              swingWindow: 1,
            },
          );

        expect(
          result.breakout.direction,
        ).toBe(
          'BREAKOUT',
        );

        expect(
          result.breakout.confirmed,
        ).toBe(true);
      },
    );

    it(
      'detects a confirmed support breakdown',
      () => {
        const snapshot =
          createSnapshot([
            15,
            12,
            15,
            12,
            15,
            12,
            15,
            10,
          ]);

        const result =
          service.calculate(
            snapshot,
            {
              swingWindow: 1,
            },
          );

        expect(
          result.breakout.direction,
        ).toBe(
          'BREAKDOWN',
        );

        expect(
          result.breakout.confirmed,
        ).toBe(true);
      },
    );

    it(
      'handles insufficient candle history',
      () => {
        const snapshot =
          createSnapshot([
            100,
            101,
            102,
          ]);

        const result =
          service.calculate(
            snapshot,
            {
              swingWindow: 2,
            },
          );

        expect(
          result.levels,
        ).toHaveLength(0);

        expect(
          result.confidence,
        ).toBe(20);

        expect(
          result.pivots,
        ).not.toBeNull();
      },
    );

    it(
      'rejects invalid swing window',
      () => {
        const snapshot =
          createSnapshot([
            100,
            101,
            102,
          ]);

        expect(() =>
          service.calculate(
            snapshot,
            {
              swingWindow: 0,
            },
          ),
        ).toThrow(
          'swingWindow must be a positive integer',
        );
      },
    );

    it(
      'rejects invalid clustering tolerance',
      () => {
        const snapshot =
          createSnapshot([
            100,
            101,
            102,
          ]);

        expect(() =>
          service.calculate(
            snapshot,
            {
              clusterTolerancePercentage: 0,
            },
          ),
        ).toThrow(
          'clusterTolerancePercentage must be greater than zero',
        );
      },
    );

    it(
      'keeps levels deterministic',
      () => {
        const snapshot =
          createSnapshot([
            100,
            102,
            105,
            102,
            100,
            103,
            106,
            103,
            101,
            104,
          ]);

        const first =
          service.calculate(
            snapshot,
            {
              swingWindow: 1,
            },
          );

        const second =
          service.calculate(
            snapshot,
            {
              swingWindow: 1,
            },
          );

        expect(second).toEqual(
          first,
        );
      },
    );
  },
);

