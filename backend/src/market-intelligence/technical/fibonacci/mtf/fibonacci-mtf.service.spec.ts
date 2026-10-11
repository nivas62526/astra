import { FibonacciMtfService } from './fibonacci-mtf.service';

import {
  FibonacciMtfInput,
} from './fibonacci-mtf.types';

import {
  FibonacciZone,
} from '../zones/fibonacci-zones.types';

describe('FibonacciMtfService', () => {
  const timeframeService = {
    get: jest.fn((interval: any) => ({
      interval,
      rank:
        interval === '1D'
          ? 3
          : interval === '4H'
            ? 2
            : 1,
      durationMinutes:
        interval === '1D'
          ? 1440
          : interval === '4H'
            ? 240
            : 60,
      category: 'SWING',
      candleBased: true,
    })),

    sort: jest.fn((intervals: any[]) =>
      [...intervals].sort(
        (a, b) =>
          (a === '1D'
            ? 3
            : a === '4H'
              ? 2
              : 1) -
          (b === '1D'
            ? 3
            : b === '4H'
              ? 2
              : 1),
      ),
    ),
  } as any;

  const service =
    new FibonacciMtfService(
      timeframeService,
    );

  const makeZone = (
    id: string,
    centerPrice: number,
    direction:
      | 'BULLISH'
      | 'BEARISH'
      | 'NEUTRAL' = 'BULLISH',
    strength = 80,
  ): FibonacciZone => ({
    id,
    lowerPrice:
      centerPrice - 0.5,
    upperPrice:
      centerPrice + 0.5,
    centerPrice,
    width: 1,

    sources: [
      {
        sourceType:
          'RETRACEMENT',
        ratio: 0.618,
        label: '61.8%',
        price: centerPrice,
        relevance: 80,
        direction,
      },
      {
        sourceType:
          'EXTENSION',
        ratio: 1.618,
        label: '161.8%',
        price:
          centerPrice + 0.2,
        relevance: 70,
        direction,
      },
    ],

    sourceCount: 2,
    uniqueSourceTypes: 2,
    strength,
    direction,
    interaction: 'INSIDE',
    distanceFromPricePercentage: 0,
  });

  const makeInputs =
    (): FibonacciMtfInput[] => [
      {
        interval: '1H' as any,
        zones: [
          makeZone(
            'H-001',
            100,
          ),
        ],
      },
      {
        interval: '4H' as any,
        zones: [
          makeZone(
            'H4-001',
            100.4,
          ),
        ],
      },
      {
        interval: '1D' as any,
        zones: [
          makeZone(
            'D-001',
            100.7,
          ),
        ],
      },
    ];

  it('creates MTF alignment from the same Fibonacci price region', () => {
    const result =
      service.calculate(
        makeInputs(),
      );

    expect(
      result.alignmentCount,
    ).toBe(1);

    expect(
      result.alignments[0]
        .timeframeCount,
    ).toBe(3);

    expect(
      result.alignments[0]
        .intervals,
    ).toEqual([
      '1H',
      '4H',
      '1D',
    ]);
  });

  it('preserves zone evidence per timeframe', () => {
    const result =
      service.calculate(
        makeInputs(),
      );

    expect(
      result.alignments[0]
        .evidence.map(
          (item) => item.zoneId,
        ),
    ).toEqual([
      'H-001',
      'H4-001',
      'D-001',
    ]);
  });

  it('does not create alignment from distant price regions', () => {
    const result =
      service.calculate([
        {
          interval: '1H' as any,
          zones: [
            makeZone(
              'H-001',
              100,
            ),
          ],
        },
        {
          interval: '4H' as any,
          zones: [
            makeZone(
              'H4-001',
              110,
            ),
          ],
        },
      ]);

    expect(
      result.alignmentCount,
    ).toBe(0);
  });

  it('requires independent timeframes by default', () => {
    const result =
      service.calculate([
        {
          interval: '1H' as any,
          zones: [
            makeZone(
              'H-001',
              100,
            ),
          ],
        },
      ]);

    expect(
      result.alignmentCount,
    ).toBe(0);
  });

  it('derives bullish direction from bullish evidence', () => {
    const result =
      service.calculate(
        makeInputs(),
      );

    expect(
      result.alignments[0]
        .direction,
    ).toBe('BULLISH');
  });

  it('returns neutral for balanced directional evidence', () => {
    const result =
      service.calculate([
        {
          interval: '1H' as any,
          zones: [
            makeZone(
              'H-001',
              100,
              'BULLISH',
              80,
            ),
          ],
        },
        {
          interval: '4H' as any,
          zones: [
            makeZone(
              'H4-001',
              100.2,
              'BEARISH',
              80,
            ),
          ],
        },
      ]);

    expect(
      result.alignments[0]
        .direction,
    ).toBe('NEUTRAL');
  });

  it('finds strongest and nearest alignment', () => {
    const result =
      service.calculate(
        [
          {
            interval:
              '1H' as any,
            zones: [
              makeZone(
                'H-001',
                100,
                'BULLISH',
                70,
              ),
              makeZone(
                'H-002',
                120,
                'BULLISH',
                95,
              ),
            ],
          },
          {
            interval:
              '4H' as any,
            zones: [
              makeZone(
                'H4-001',
                100.2,
                'BULLISH',
                70,
              ),
              makeZone(
                'H4-002',
                120.2,
                'BULLISH',
                95,
              ),
            ],
          },
        ],
        100.1,
      );

    expect(
      result.strongestAlignment
        ?.centerPrice,
    ).toBe(120.1);

    expect(
      result.nearestAlignment
        ?.centerPrice,
    ).toBe(100.1);
  });

  it('supports configurable minimum timeframe evidence', () => {
    const result =
      service.calculate(
        makeInputs(),
        null,
        {
          minimumTimeframeCount: 3,
        },
      );

    expect(
      result.alignmentCount,
    ).toBe(1);

    const filtered =
      service.calculate(
        makeInputs(),
        null,
        {
          minimumTimeframeCount: 4,
        },
      );

    expect(
      filtered.alignmentCount,
    ).toBe(0);
  });

  it('supports configurable minimum alignment score', () => {
    const result =
      service.calculate(
        makeInputs(),
        null,
        {
          minimumAlignmentScore: 89,
        },
      );

    expect(
      result.alignments.some(
        (alignment) =>
          alignment.alignmentScore === 89,
      ),
    ).toBe(true);

    const filtered =
      service.calculate(
        makeInputs(),
        null,
        {
          minimumAlignmentScore: 90,
        },
      );

    expect(
      filtered.alignments.some(
        (alignment) =>
          alignment.alignmentScore === 89,
      ),
    ).toBe(false);
  });
  it('tracks current price and confidence', () => {
    const result =
      service.calculate(
        makeInputs(),
        100.2,
      );

    expect(
      result.currentPrice,
    ).toBe(100.2);

    expect(
      result.confidence,
    ).toBe(100);
  });

  it('rejects duplicate timeframes', () => {
    expect(() =>
      service.calculate([
        {
          interval:
            '1H' as any,
          zones: [
            makeZone(
              'A',
              100,
            ),
          ],
        },
        {
          interval:
            '1H' as any,
          zones: [
            makeZone(
              'B',
              100,
            ),
          ],
        },
      ]),
    ).toThrow(
      'Duplicate Fibonacci MTF timeframes are not allowed',
    );
  });

  it('rejects invalid current price', () => {
    expect(() =>
      service.calculate(
        makeInputs(),
        0,
      ),
    ).toThrow(
      'Current price must be null or a finite number greater than zero',
    );
  });

  it('is deterministic', () => {
    const first =
      service.calculate(
        makeInputs(),
      );

    const second =
      service.calculate(
        [...makeInputs()].reverse(),
      );

    expect(second).toEqual(
      first,
    );
  });
});



