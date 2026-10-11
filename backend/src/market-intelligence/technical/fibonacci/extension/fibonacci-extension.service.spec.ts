import { FibonacciExtensionService } from './fibonacci-extension.service';
import { FibonacciSwingPair } from '../swing/fibonacci-swing.types';

function pair(
  direction: 'BULLISH' | 'BEARISH',
): FibonacciSwingPair {
  const low = {
    index:
      direction === 'BULLISH'
        ? 1
        : 5,
    timestamp:
      '2026-01-01T00:00:00.000Z',
    price: 100,
    type: 'SWING_LOW' as const,
    strength: 80,
    leftBars: 2,
    rightBars: 2,
    confirmed: true,
  };

  const high = {
    index:
      direction === 'BULLISH'
        ? 5
        : 1,
    timestamp:
      '2026-01-05T00:00:00.000Z',
    price: 150,
    type: 'SWING_HIGH' as const,
    strength: 90,
    leftBars: 2,
    rightBars: 2,
    confirmed: true,
  };

  return {
    low,
    high,
    direction,
    range: 50,
    rangePercentage: 50,
    strength: 85,
  };
}

describe(
  'FibonacciExtensionService',
  () => {
    let service: FibonacciExtensionService;

    beforeEach(() => {
      service =
        new FibonacciExtensionService();
    });

    it(
      'calculates standard bullish extension levels',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            150,
          );

        expect(
          result.levels.find(
            (x) => x.ratio === 1.272,
          )!.price,
        ).toBeCloseTo(163.6, 8);

        expect(
          result.levels.find(
            (x) => x.ratio === 1.618,
          )!.price,
        ).toBeCloseTo(180.9, 8);

        expect(
          result.levels.find(
            (x) => x.ratio === 2,
          )!.price,
        ).toBeCloseTo(200, 8);
      },
    );

    it(
      'calculates standard bearish extension levels',
      () => {
        const result =
          service.calculate(
            pair('BEARISH'),
            150,
          );

        expect(
          result.levels.find(
            (x) => x.ratio === 1.272,
          )!.price,
        ).toBeCloseTo(86.4, 8);

        expect(
          result.levels.find(
            (x) => x.ratio === 1.618,
          )!.price,
        ).toBeCloseTo(69.1, 8);
      },
    );

    it(
      'detects a touched extension target',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            163.6,
          );

        const level =
          result.levels.find(
            (x) => x.ratio === 1.272,
          )!;

        expect(level.touched).toBe(true);
        expect(level.reached).toBe(true);
        expect(level.state).toBe(
          'REACHED',
        );
      },
    );

    it(
      'detects a crossed bullish target',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            185,
          );

        const level =
          result.levels.find(
            (x) => x.ratio === 1.618,
          )!;

        expect(level.reached).toBe(true);
        expect(level.crossed).toBe(true);
        expect(level.state).toBe(
          'CROSSED',
        );
      },
    );

    it(
      'detects a crossed bearish target',
      () => {
        const result =
          service.calculate(
            pair('BEARISH'),
            65,
          );

        const level =
          result.levels.find(
            (x) => x.ratio === 1.618,
          )!;

        expect(level.reached).toBe(true);
        expect(level.crossed).toBe(true);
        expect(level.state).toBe(
          'CROSSED',
        );
      },
    );

    it(
      'keeps future targets pending',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            150,
          );

        expect(
          result.levels.every(
            (level) =>
              level.state ===
              'PENDING',
          ),
        ).toBe(true);
      },
    );

    it(
      'finds the nearest target',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            160,
          );

        expect(
          result.nearestTarget!.ratio,
        ).toBe(1.272);
      },
    );

    it(
      'tracks reached targets',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            205,
          );

        expect(
          result.reachedTargets.map(
            (level) => level.ratio,
          ),
        ).toEqual([
          1.272,
          1.618,
          2,
        ]);
      },
    );

    it(
      'supports custom extension ratios',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            150,
            {
              ratios: [
                1.272,
                1.5,
                2.5,
              ],
            },
          );

        expect(
          result.levels.map(
            (level) => level.ratio,
          ),
        ).toEqual([
          1.272,
          1.5,
          2.5,
        ]);
      },
    );

    it(
      'sorts custom ratios deterministically',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
            150,
            {
              ratios: [
                2,
                1.272,
                1.618,
              ],
            },
          );

        expect(
          result.levels.map(
            (level) => level.ratio,
          ),
        ).toEqual([
          1.272,
          1.618,
          2,
        ]);
      },
    );

    it(
      'handles missing current price',
      () => {
        const result =
          service.calculate(
            pair('BULLISH'),
          );

        expect(
          result.currentPrice,
        ).toBeNull();

        expect(
          result.nearestTarget,
        ).toBeNull();

        expect(
          result.reachedTargets,
        ).toHaveLength(0);

        expect(
          result.levels.every(
            (level) =>
              level.state ===
              'PENDING',
          ),
        ).toBe(true);
      },
    );

    it(
      'rejects equal anchors',
      () => {
        const p =
          pair('BULLISH');

        p.high.price =
          p.low.price;

        expect(() =>
          service.calculate(p),
        ).toThrow(
          'Fibonacci anchor prices must not be equal',
        );
      },
    );

    it(
      'rejects invalid extension ratios',
      () => {
        expect(() =>
          service.calculate(
            pair('BULLISH'),
            null,
            {
              ratios: [
                1,
                0.618,
                -1,
              ],
            },
          ),
        ).toThrow(
          'Fibonacci extension ratios must be finite numbers greater than 1',
        );
      },
    );

    it(
      'is deterministic',
      () => {
        const p =
          pair('BULLISH');

        expect(
          service.calculate(
            p,
            175,
          ),
        ).toEqual(
          service.calculate(
            p,
            175,
          ),
        );
      },
    );
  },
);
