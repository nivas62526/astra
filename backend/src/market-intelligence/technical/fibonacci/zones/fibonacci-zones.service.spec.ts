import { FibonacciZonesService } from './fibonacci-zones.service';
import {
  FibonacciZoneLevelInput,
} from './fibonacci-zones.types';

describe('FibonacciZonesService', () => {
  let service: FibonacciZonesService;

  const level = (
    sourceType:
      | 'RETRACEMENT'
      | 'EXTENSION'
      | 'PROJECTION',
    ratio: number,
    price: number,
    relevance = 80,
    direction:
      | 'BULLISH'
      | 'BEARISH'
      | 'NEUTRAL' = 'NEUTRAL',
  ): FibonacciZoneLevelInput => ({
    sourceType,
    ratio,
    label: `${ratio * 100}%`,
    price,
    relevance,
    direction,
  });

  beforeEach(() => {
    service = new FibonacciZonesService();
  });

  it('creates a zone from overlapping Fibonacci levels', () => {
    const result = service.calculate([
      level('RETRACEMENT', 0.618, 190),
      level('EXTENSION', 1.618, 190.5),
    ]);

    expect(result.zoneCount).toBe(1);
    expect(result.zones[0].lowerPrice).toBe(190);
    expect(result.zones[0].upperPrice).toBe(190.5);
    expect(result.zones[0].sourceCount).toBe(2);
  });

  it('preserves source diversity', () => {
    const result = service.calculate([
      level('RETRACEMENT', 0.618, 190),
      level('EXTENSION', 1.618, 190.4),
      level('PROJECTION', 1.618, 190.6),
    ]);

    expect(
      result.zones[0].uniqueSourceTypes,
    ).toBe(3);
  });

  it('keeps distant levels in separate zones', () => {
    const result = service.calculate([
      level('RETRACEMENT', 0.382, 180),
      level('EXTENSION', 1.618, 190),
    ]);

    expect(result.zoneCount).toBe(2);
  });

  it('merges overlapping clusters deterministically', () => {
    const result = service.calculate([
      level('RETRACEMENT', 0.5, 190),
      level('EXTENSION', 1.272, 190.5),
      level('PROJECTION', 1, 191),
    ]);

    expect(result.zoneCount).toBe(1);
    expect(
      result.zones[0].sources.map(
        (source) => source.price,
      ),
    ).toEqual([190, 190.5, 191]);
  });

  it('does not allow a zone to exceed maximum width', () => {
    const result = service.calculate(
      [
        level('RETRACEMENT', 0.5, 190),
        level('EXTENSION', 1.272, 191),
        level('PROJECTION', 1, 194),
      ],
      null,
      {
        clusterTolerancePercentage: 1,
        maximumZoneWidthPercentage: 1,
      },
    );

    expect(result.zoneCount).toBe(2);
  });

  it('detects current price inside a zone', () => {
    const result = service.calculate(
      [
        level('RETRACEMENT', 0.618, 190),
        level('EXTENSION', 1.618, 191),
      ],
      190.5,
    );

    expect(
      result.zones[0].interaction,
    ).toBe('INSIDE');
  });

  it('derives bullish direction from source evidence', () => {
    const result = service.calculate([
      level(
        'RETRACEMENT',
        0.618,
        190,
        80,
        'BULLISH',
      ),
      level(
        'EXTENSION',
        1.618,
        190.5,
        80,
        'BULLISH',
      ),
    ]);

    expect(
      result.zones[0].direction,
    ).toBe('BULLISH');
  });

  it('derives bearish direction from source evidence', () => {
    const result = service.calculate([
      level(
        'RETRACEMENT',
        0.618,
        190,
        80,
        'BEARISH',
      ),
      level(
        'EXTENSION',
        1.618,
        190.5,
        80,
        'BEARISH',
      ),
    ]);

    expect(
      result.zones[0].direction,
    ).toBe('BEARISH');
  });

  it('returns neutral for balanced directional evidence', () => {
    const result = service.calculate([
      level(
        'RETRACEMENT',
        0.618,
        190,
        80,
        'BULLISH',
      ),
      level(
        'EXTENSION',
        1.618,
        190.5,
        80,
        'BEARISH',
      ),
    ]);

    expect(
      result.zones[0].direction,
    ).toBe('NEUTRAL');
  });

  it('finds the nearest zone', () => {
    const result = service.calculate(
      [
        level('RETRACEMENT', 0.382, 180),
        level('EXTENSION', 1.272, 200),
      ],
      181,
    );

    expect(
      result.nearestZone?.centerPrice,
    ).toBe(180);
  });

  it('handles missing current price', () => {
    const result = service.calculate([
      level('RETRACEMENT', 0.618, 190),
    ]);

    expect(result.currentPrice).toBeNull();
    expect(result.nearestZone).toBeNull();
    expect(
      result.zones[0].interaction,
    ).toBe('BELOW');
  });

  it('supports a single isolated Fibonacci level', () => {
    const result = service.calculate([
      level('RETRACEMENT', 0.618, 190),
    ]);

    expect(result.zoneCount).toBe(1);
    expect(result.zones[0].lowerPrice).toBe(190);
    expect(result.zones[0].upperPrice).toBe(190);
    expect(result.zones[0].width).toBe(0);
  });

  it('rejects missing levels', () => {
    expect(() =>
      service.calculate([]),
    ).toThrow(
      'Fibonacci zone levels are required',
    );
  });

  it('rejects invalid prices', () => {
    expect(() =>
      service.calculate([
        level(
          'RETRACEMENT',
          0.618,
          0,
        ),
      ]),
    ).toThrow(
      'Fibonacci zone level prices must be finite numbers greater than zero',
    );
  });

  it('rejects invalid relevance', () => {
    expect(() =>
      service.calculate([
        level(
          'RETRACEMENT',
          0.618,
          190,
          101,
        ),
      ]),
    ).toThrow(
      'Fibonacci zone relevance must be between 0 and 100',
    );
  });

  it('is deterministic', () => {
    const levels = [
      level('EXTENSION', 1.618, 190.5),
      level('RETRACEMENT', 0.618, 190),
      level('PROJECTION', 1.272, 190.4),
    ];

    const first = service.calculate(
      levels,
      190.2,
    );

    const second = service.calculate(
      [...levels].reverse(),
      190.2,
    );

    expect(first).toEqual(second);
  });
});