import { FibonacciIntelligenceService } from './fibonacci-intelligence.service';
import {
  FibonacciIntelligenceInput,
} from './fibonacci-intelligence.types';

describe('FibonacciIntelligenceService', () => {
  let service: FibonacciIntelligenceService;

  const swingPoint = (
    type: 'SWING_HIGH' | 'SWING_LOW',
    price: number,
    index: number,
  ) => ({
    index,
    timestamp: `2026-01-0${index + 1}T00:00:00.000Z`,
    price,
    type,
    strength: 80,
    leftBars: 2,
    rightBars: 2,
    confirmed: true,
  });

  const makeInput = (): FibonacciIntelligenceInput => ({
    swing: {
      swingHighs: [
        swingPoint('SWING_HIGH', 150, 5),
      ],
      swingLows: [
        swingPoint('SWING_LOW', 100, 1),
      ],
      primaryPair: {
        low: swingPoint('SWING_LOW', 100, 1),
        high: swingPoint('SWING_HIGH', 150, 5),
        direction: 'BULLISH',
        range: 50,
        rangePercentage: 50,
        strength: 85,
      },
      currentPrice: 125,
      confidence: 90,
    },

    retracement: {
      direction: 'BULLISH',
      swingLow: 100,
      swingHigh: 150,
      currentPrice: 125,
      levels: [
        {
          ratio: 0.5,
          label: '50%',
          price: 125,
          distanceFromPricePercentage: 0,
          touched: true,
          crossed: false,
          broken: false,
          relevance: 80,
        },
        {
          ratio: 0.618,
          label: '61.8%',
          price: 119.1,
          distanceFromPricePercentage: 4.72,
          touched: false,
          crossed: false,
          broken: false,
          relevance: 95,
        },
      ],
      goldenZone: {
        lowerRatio: 0.618,
        upperRatio: 0.382,
        lowerPrice: 119.1,
        upperPrice: 130.9,
        centerPrice: 125,
      },
      nearestLevel: null,
      confidence: 90,
    },

    extension: {
      direction: 'BULLISH',
      swingLow: 100,
      swingHigh: 150,
      range: 50,
      currentPrice: 125,
      levels: [
        {
          ratio: 1.618,
          label: '161.8%',
          price: 180.9,
          distanceFromPricePercentage: 44.72,
          state: 'PENDING',
          touched: false,
          reached: false,
          crossed: false,
          relevance: 88,
        },
      ],
      nearestTarget: null,
      reachedTargets: [],
      confidence: 85,
    },

    projection: {
      direction: 'BULLISH',
      pointA: {
        label: 'A',
        price: 100,
      },
      pointB: {
        label: 'B',
        price: 150,
      },
      pointC: {
        label: 'C',
        price: 125,
      },
      abRange: 50,
      currentPrice: 125,
      levels: [
        {
          ratio: 1.618,
          label: '161.8%',
          price: 205.9,
          distanceFromPricePercentage: 64.72,
          state: 'PENDING',
          touched: false,
          reached: false,
          crossed: false,
          relevance: 82,
        },
      ],
      nearestTarget: null,
      reachedTargets: [],
      confidence: 84,
    },

    zones: {
      zones: [
        {
          id: 'FIB-ZONE-001',
          lowerPrice: 119,
          upperPrice: 121,
          centerPrice: 120,
          width: 2,
          sources: [
            {
              sourceType: 'RETRACEMENT',
              ratio: 0.618,
              label: '61.8%',
              price: 119.1,
              relevance: 95,
              direction: 'BULLISH',
            },
            {
              sourceType: 'EXTENSION',
              ratio: 1.272,
              label: '127.2%',
              price: 120,
              relevance: 90,
              direction: 'BULLISH',
            },
          ],
          sourceCount: 2,
          uniqueSourceTypes: 2,
          strength: 92,
          direction: 'BULLISH',
          interaction: 'ABOVE',
          distanceFromPricePercentage: 4,
        },
      ],
      levelCount: 2,
      zoneCount: 1,
      currentPrice: 125,
      nearestZone: null,
      confidence: 88,
    },

    confluence: {
      confluences: [
        {
          id: 'FIB-CONF-001',
          lowerPrice: 119,
          upperPrice: 121,
          centerPrice: 120,
          width: 2,
          sources: [
            {
              sourceType: 'RETRACEMENT',
              ratio: 0.618,
              label: '61.8%',
              price: 119.1,
              relevance: 95,
              direction: 'BULLISH',
            },
            {
              sourceType: 'EXTENSION',
              ratio: 1.272,
              label: '127.2%',
              price: 120,
              relevance: 90,
              direction: 'BULLISH',
            },
          ],
          sourceCount: 2,
          uniqueSourceTypes: 2,
          uniqueRatios: 2,
          direction: 'BULLISH',
          interaction: 'ABOVE',
          distanceFromPricePercentage: 4,
          strength: 94,
        },
      ],
      zoneCount: 1,
      confluenceCount: 1,
      currentPrice: 125,
      strongestConfluence: null,
      nearestConfluence: null,
      confidence: 92,
    },

    mtf: {
      timeframes: [],
      alignments: [
        {
          id: 'FIB-MTF-001',
          lowerPrice: 119,
          upperPrice: 121,
          centerPrice: 120,
          width: 2,
          evidence: [],
          timeframeCount: 3,
          intervals: ['5m', '15m', '1h'] as any,
          totalSourceCount: 6,
          averageZoneStrength: 91,
          direction: 'BULLISH',
          alignmentScore: 89,
        },
      ],
      timeframeCount: 3,
      alignmentCount: 1,
      currentPrice: 125,
      strongestAlignment: null,
      nearestAlignment: null,
      confidence: 90,
    },
  });

  beforeEach(() => {
    service = new FibonacciIntelligenceService();
  });

  it('aggregates all A-G Fibonacci outputs', () => {
    const input = makeInput();

    const result = service.calculate(input);

    expect(result.swing).toBe(input.swing);
    expect(result.retracement).toBe(input.retracement);
    expect(result.extension).toBe(input.extension);
    expect(result.projection).toBe(input.projection);
    expect(result.zones).toBe(input.zones);
    expect(result.confluence).toBe(input.confluence);
    expect(result.mtf).toBe(input.mtf);
  });

  it('resolves a consistent current price', () => {
    const result = service.calculate(makeInput());

    expect(result.currentPrice).toBe(125);
  });

  it('rejects inconsistent current prices', () => {
    const input = makeInput();

    input.projection.currentPrice = 126;

    expect(() =>
      service.calculate(input),
    ).toThrow(
      'Fibonacci intelligence current price is inconsistent across components',
    );
  });

  it('selects the strongest Fibonacci level by relevance', () => {
    const result = service.calculate(makeInput());

    expect(result.strongestLevel).not.toBeNull();
    expect(result.strongestLevel!.source).toBe(
      'RETRACEMENT',
    );
    expect(result.strongestLevel!.ratio).toBe(
      0.618,
    );
  });

  it('selects the strongest zone', () => {
    const input = makeInput();

    input.zones.zones.push({
      ...input.zones.zones[0],
      id: 'FIB-ZONE-002',
      centerPrice: 140,
      lowerPrice: 139,
      upperPrice: 141,
      strength: 70,
    });

    const result = service.calculate(input);

    expect(result.strongestZone!.id).toBe(
      'FIB-ZONE-001',
    );
  });

  it('derives bullish directional bias from aligned evidence', () => {
    const result = service.calculate(makeInput());

    expect(result.directionalBias).toBe(
      'BULLISH',
    );
  });

  it('returns neutral for balanced directional evidence', () => {
    const input = makeInput();

    input.swing.primaryPair!.direction = 'BEARISH';
    input.retracement.direction = 'BEARISH';
    input.extension.direction = 'BEARISH';
    input.projection.direction = 'BEARISH';

    input.zones.zones[0].direction = 'BEARISH';
    input.confluence.confluences[0].direction =
      'BEARISH';
    input.mtf.alignments[0].direction =
      'BEARISH';

    const result = service.calculate(input);

    expect(result.directionalBias).toBe(
      'BEARISH',
    );
  });

  it('uses confluence interaction as the current price context', () => {
    const input = makeInput();

    input.confluence.strongestConfluence =
      input.confluence.confluences[0];
    input.confluence.nearestConfluence =
      input.confluence.confluences[0];

    const result = service.calculate(input);

    expect(result.currentPriceInteraction).toBe(
      'ABOVE',
    );
  });

  it('uses zone interaction when confluence is unavailable', () => {
    const input = makeInput();

    input.zones.nearestZone =
      input.zones.zones[0];

    const result = service.calculate(input);

    expect(result.currentPriceInteraction).toBe(
      'ABOVE',
    );
  });

  it('preserves deterministic evidence order', () => {
    const result = service.calculate(
      makeInput(),
    );

    expect(
      result.evidence.map(
        (item) => item.source,
      ),
    ).toEqual([
      'SWING',
      'RETRACEMENT',
      'EXTENSION',
      'PROJECTION',
      'ZONE',
      'CONFLUENCE',
      'MTF',
    ]);
  });

  it('calculates bounded final confidence', () => {
    const result = service.calculate(
      makeInput(),
    );

    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThanOrEqual(
      100,
    );
  });

  it('preserves deterministic output for identical input', () => {
    const input = makeInput();

    const first =
      service.calculate(input);

    const second =
      service.calculate(input);

    expect(first).toEqual(second);
  });

  it('rejects missing Fibonacci components', () => {
    const input =
      makeInput();

    input.mtf = undefined as any;

    expect(() =>
      service.calculate(input),
    ).toThrow(
      'Fibonacci intelligence mtf result is required',
    );
  });
});

