import { FibonacciConfluenceService } from './fibonacci-confluence.service';
import { FibonacciZone } from '../zones/fibonacci-zones.types';

describe('FibonacciConfluenceService', () => {
  let service: FibonacciConfluenceService;

  const makeZone = (
    overrides: Partial<FibonacciZone> = {},
  ): FibonacciZone => ({
    id: 'FIB-ZONE-001',

    lowerPrice: 190,
    upperPrice: 190.5,
    centerPrice: 190.25,
    width: 0.5,

    sources: [
      {
        sourceType: 'RETRACEMENT',
        ratio: 0.618,
        label: '61.8%',
        price: 190,
        relevance: 80,
        direction: 'BULLISH',
      },
      {
        sourceType: 'EXTENSION',
        ratio: 1.618,
        label: '161.8%',
        price: 190.5,
        relevance: 80,
        direction: 'BULLISH',
      },
      {
        sourceType: 'PROJECTION',
        ratio: 1.272,
        label: '127.2%',
        price: 190.4,
        relevance: 70,
        direction: 'BULLISH',
      },
    ],

    sourceCount: 3,
    uniqueSourceTypes: 3,

    strength: 85,

    direction: 'BULLISH',

    interaction: 'INSIDE',

    distanceFromPricePercentage: 0,

    ...overrides,
  });

  beforeEach(() => {
    service = new FibonacciConfluenceService();
  });

  it(
    'creates confluence from a multi-source zone',
    () => {
      const result =
        service.calculate(
          [makeZone()],
          190.2,
        );

      expect(
        result.confluenceCount,
      ).toBe(1);

      expect(
        result.confluences[0].sourceCount,
      ).toBe(3);

      expect(
        result.confluences[0]
          .uniqueSourceTypes,
      ).toBe(3);
    },
  );

  it(
    'preserves independent Fibonacci source evidence',
    () => {
      const result =
        service.calculate([
          makeZone(),
        ]);

      expect(
        result.confluences[0].sources
          .map(
            (source) =>
              source.sourceType,
          ),
      ).toEqual([
        'RETRACEMENT',
        'EXTENSION',
        'PROJECTION',
      ]);
    },
  );

  it(
    'tracks ratio diversity',
    () => {
      const result =
        service.calculate([
          makeZone(),
        ]);

      expect(
        result.confluences[0]
          .uniqueRatios,
      ).toBe(3);
    },
  );

  it(
    'does not treat a single Fibonacci source as confluence by default',
    () => {
      const base = makeZone();

      const zone = makeZone({
        sourceCount: 1,
        uniqueSourceTypes: 1,
        sources: [
          base.sources[0],
        ],
      });

      const result =
        service.calculate([zone]);

      expect(
        result.confluenceCount,
      ).toBe(0);
    },
  );

  it(
    'requires independent source types by default',
    () => {
      const base = makeZone();

      const zone = makeZone({
        sourceCount: 3,
        uniqueSourceTypes: 1,

        sources: base.sources.map(
          (source) => ({
            ...source,
            sourceType:
              'RETRACEMENT',
          }),
        ),
      });

      const result =
        service.calculate([zone]);

      expect(
        result.confluenceCount,
      ).toBe(0);
    },
  );

  it(
    'derives bullish direction from source evidence',
    () => {
      const result =
        service.calculate([
          makeZone(),
        ]);

      expect(
        result.confluences[0]
          .direction,
      ).toBe('BULLISH');
    },
  );

  it(
    'returns neutral for balanced directional evidence',
    () => {
      const base = makeZone();

      const zone = makeZone({
        sources: [
          {
            ...base.sources[0],
            direction: 'BULLISH',
          },
          {
            ...base.sources[1],
            direction: 'BEARISH',
          },
        ],

        sourceCount: 2,
        uniqueSourceTypes: 2,
      });

      const result =
        service.calculate([zone]);

      expect(
        result.confluences[0]
          .direction,
      ).toBe('NEUTRAL');
    },
  );

  it(
    'detects current price inside confluence',
    () => {
      const result =
        service.calculate(
          [makeZone()],
          190.25,
        );

      expect(
        result.confluences[0]
          .interaction,
      ).toBe('INSIDE');
    },
  );

  it(
    'finds strongest and nearest confluence',
    () => {
      const strong =
        makeZone({
          strength: 95,
          centerPrice: 190,
        });

      const weak =
        makeZone({
          id: 'FIB-ZONE-002',
          centerPrice: 200,
          lowerPrice: 199.5,
          upperPrice: 200.5,
          strength: 60,
        });

      const result =
        service.calculate(
          [weak, strong],
          190.1,
        );

      expect(
        result.strongestConfluence
          ?.centerPrice,
      ).toBe(190);

      expect(
        result.nearestConfluence
          ?.centerPrice,
      ).toBe(190);
    },
  );

  it(
    'supports configurable minimum evidence',
    () => {
      const base = makeZone();

      const zone = makeZone({
        sourceCount: 2,
        uniqueSourceTypes: 2,
        sources:
          base.sources.slice(0, 2),
      });

      const result =
        service.calculate(
          [zone],
          null,
          {
            minimumSourceCount: 2,
            minimumUniqueSourceTypes: 2,
          },
        );

      expect(
        result.confluenceCount,
      ).toBe(1);
    },
  );

  it(
    'rejects invalid current price',
    () => {
      expect(() =>
        service.calculate(
          [makeZone()],
          0,
        ),
      ).toThrow(
        'Fibonacci confluence current price must be greater than zero',
      );
    },
  );

  it(
    'rejects invalid zones',
    () => {
      expect(() =>
        service.calculate([
          makeZone({
            sources: [],
          }),
        ]),
      ).toThrow(
        'Invalid Fibonacci zone',
      );
    },
  );

  it(
    'is deterministic',
    () => {
      const a =
        makeZone({
          id: 'A',
          strength: 90,
        });

      const b =
        makeZone({
          id: 'B',
          centerPrice: 200,
          lowerPrice: 199.5,
          upperPrice: 200.5,
          strength: 70,
        });

      expect(
        service.calculate(
          [a, b],
          190.2,
        ),
      ).toEqual(
        service.calculate(
          [b, a],
          190.2,
        ),
      );
    },
  );
});
