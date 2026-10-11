import { FibonacciProjectionService } from './fibonacci-projection.service';
import {
  FibonacciProjectionPoint,
} from './fibonacci-projection.types';

describe('FibonacciProjectionService', () => {
  let service: FibonacciProjectionService;

  const bullishA: FibonacciProjectionPoint = {
    label: 'A',
    price: 100,
  };

  const bullishB: FibonacciProjectionPoint = {
    label: 'B',
    price: 150,
  };

  const bullishC: FibonacciProjectionPoint = {
    label: 'C',
    price: 125,
  };

  const bearishA: FibonacciProjectionPoint = {
    label: 'A',
    price: 150,
  };

  const bearishB: FibonacciProjectionPoint = {
    label: 'B',
    price: 100,
  };

  const bearishC: FibonacciProjectionPoint = {
    label: 'C',
    price: 125,
  };

  beforeEach(() => {
    service = new FibonacciProjectionService();
  });

  it('calculates standard bullish projection levels', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
    );

    expect(result.abRange).toBe(50);
    expect(result.levels.map((level) => level.price)).toEqual([
      175,
      188.6,
      205.9,
      225,
      255.9,
    ]);
  });

  it('calculates standard bearish projection levels', () => {
    const result = service.calculate(
      bearishA,
      bearishB,
      bearishC,
      'BEARISH',
    );

    expect(result.abRange).toBe(50);
    expect(result.levels.map((level) => level.price)).toEqual([
      75,
      61.4,
      44.1,
      25,
      -5.9,
    ]);
  });

  it('detects a touched bullish projection target', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      175,
    );

    expect(result.levels[0].touched).toBe(true);
    expect(result.levels[0].reached).toBe(true);
  });

  it('detects a crossed bullish projection target', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      190,
    );

    expect(result.levels[0].crossed).toBe(true);
    expect(result.levels[0].state).toBe('CROSSED');
  });

  it('detects a crossed bearish projection target', () => {
    const result = service.calculate(
      bearishA,
      bearishB,
      bearishC,
      'BEARISH',
      60,
    );

    expect(result.levels[0].crossed).toBe(true);
    expect(result.levels[0].state).toBe('CROSSED');
  });

  it('keeps future bullish targets pending', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      160,
    );

    expect(
      result.levels.every(
        (level) => level.state === 'PENDING',
      ),
    ).toBe(true);
  });

  it('finds the nearest projection target', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      184,
    );

    expect(result.nearestTarget?.ratio).toBe(1.272);
  });

  it('tracks reached projection targets', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      210,
    );

    expect(
      result.reachedTargets.map(
        (level) => level.ratio,
      ),
    ).toEqual([1, 1.272, 1.618]);
  });

  it('supports custom projection ratios', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      null,
      {
        ratios: [2, 0.5, 1.5],
      },
    );

    expect(
      result.levels.map((level) => level.ratio),
    ).toEqual([0.5, 1.5, 2]);
  });

  it('sorts custom ratios deterministically', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      null,
      {
        ratios: [2.618, 1, 1.618, 1.272],
      },
    );

    expect(
      result.levels.map((level) => level.ratio),
    ).toEqual([1, 1.272, 1.618, 2.618]);
  });

  it('handles missing current price', () => {
    const result = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      null,
    );

    expect(result.currentPrice).toBeNull();
    expect(result.nearestTarget).toBeNull();
    expect(result.reachedTargets).toEqual([]);
  });

  it('rejects equal A and B anchors', () => {
    expect(() =>
      service.calculate(
        { label: 'A', price: 100 },
        { label: 'B', price: 100 },
        bullishC,
        'BULLISH',
      ),
    ).toThrow(
      'Fibonacci projection points A and B must not be equal',
    );
  });

  it('rejects equal B and C anchors', () => {
    expect(() =>
      service.calculate(
        bullishA,
        bullishB,
        { label: 'C', price: 150 },
        'BULLISH',
      ),
    ).toThrow(
      'Fibonacci projection points B and C must not be equal',
    );
  });

  it('rejects invalid projection ratios', () => {
    expect(() =>
      service.calculate(
        bullishA,
        bullishB,
        bullishC,
        'BULLISH',
        null,
        {
          ratios: [1, 0, -1, Number.NaN],
        },
      ),
    ).toThrow(
      'Fibonacci projection ratios must be finite numbers greater than zero',
    );
  });

  it('is deterministic', () => {
    const first = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      200,
    );

    const second = service.calculate(
      bullishA,
      bullishB,
      bullishC,
      'BULLISH',
      200,
    );

    expect(first).toEqual(second);
  });
});
