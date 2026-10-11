import {
  IntermarketObservation,
  IntermarketRelationshipInput,
} from './intermarket-intelligence.types';
import { IntermarketIntelligenceService } from './intermarket-intelligence.service';

describe('IntermarketIntelligenceService', () => {
  const service = new IntermarketIntelligenceService();
  const timestamps = [
    '2026-10-01T00:00:00.000Z',
    '2026-10-02T00:00:00.000Z',
    '2026-10-03T00:00:00.000Z',
    '2026-10-04T00:00:00.000Z',
    '2026-10-05T00:00:00.000Z',
  ];
  const observations = (
    closes: readonly number[],
    source = 'test-source',
  ): IntermarketObservation[] =>
    closes.map((close, index) => ({
      timestamp: timestamps[index],
      close,
      source,
    }));
  const input = (
    relatedObservations: Readonly<
      Record<string, readonly IntermarketObservation[]>
    >,
  ): IntermarketRelationshipInput => ({
    target: {
      symbol: 'NIFTY',
      assetClass: 'INDEX',
      market: 'NSE',
      currency: 'INR',
    },
    related: Object.keys(relatedObservations).map((symbol) => ({
      symbol,
      assetClass: 'INDEX',
      market: 'TEST',
      currency: 'USD',
    })),
    targetObservations: observations([100, 110, 99, 108.9, 98.01]),
    relatedObservations,
  });

  it('calculates correlation from valid aligned return observations', () => {
    const result = service.analyze(
      input({ USDINR: observations([100, 110, 99, 108.9, 98.01]) }),
    );

    expect(result.availability).toBe('AVAILABLE');
    expect(result.relationships[0]).toMatchObject({
      relatedSymbol: 'USDINR',
      coefficient: 1,
      sampleSize: 4,
      valid: true,
    });
    expect(result.signals[0].state).toBe('CONFIRMING');
    expect(result.evidence[0]).toContain('correlation is not causation');
  });

  it('classifies negative and near-zero correlations without assigning causation', () => {
    const result = service.analyze(
      input({
        CRUDE: observations([100, 90, 99, 89.1, 98.01]),
        VIX: observations([100, 110, 121, 108.9, 98.01]),
      }),
    );

    expect(result.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ relatedSymbol: 'CRUDE', coefficient: -1 }),
        expect.objectContaining({ relatedSymbol: 'VIX', coefficient: 0 }),
      ]),
    );
    expect(result.signals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          relatedSymbol: 'CRUDE',
          state: 'CONFIRMING',
        }),
        expect.objectContaining({ relatedSymbol: 'VIX', state: 'NEUTRAL' }),
      ]),
    );
  });

  it('does not divide by zero for constant-price series', () => {
    const result = service.analyze(
      input({ BOND10Y: observations([100, 100, 100, 100, 100]) }),
    );

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.relationships[0]).toMatchObject({
      coefficient: null,
      valid: false,
    });
    expect(result.signals[0].state).toBe('INSUFFICIENT_DATA');
  });

  it('rejects invalid and duplicate observations explicitly', () => {
    const result = service.analyze(
      input({
        USDINR: [
          ...observations([100, 110, 99, 108.9, 98.01]),
          { timestamp: timestamps[1], close: 110, source: 'test-source' },
          { timestamp: 'invalid', close: 1, source: 'test-source' },
          { timestamp: timestamps[4], close: 0, source: 'test-source' },
        ],
      }),
    );

    expect(result.availability).toBe('AVAILABLE');
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('duplicate timestamp'),
        expect.stringContaining('invalid observation'),
      ]),
    );
  });

  it('reports insufficient history and mismatched sessions without silently aligning them', () => {
    const result = service.analyze(
      input({
        USDINR: observations([100, 110, 99]).map((item, index) => ({
          ...item,
          timestamp: timestamps[index + 1],
        })),
      }),
    );

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.relationships[0]).toMatchObject({
      sampleSize: 2,
      valid: false,
    });
    expect(result.signals[0].state).toBe('INSUFFICIENT_DATA');
    expect(result.warnings).toContain(
      'USDINR observations were not fully time-aligned with the target market.',
    );
  });

  it('warns about stale related-market observations', () => {
    const stale = observations([100, 110, 99, 108.9, 98.01]).map((item) => ({
      ...item,
      timestamp: item.timestamp.replace('10-', '09-'),
    }));
    const result = service.analyze(input({ USDINR: stale }));

    expect(result.warnings).toEqual(
      expect.arrayContaining([
        'USDINR observations were not fully time-aligned with the target market.',
        'USDINR latest observation is stale relative to the target market.',
      ]),
    );
  });

  it('returns UNAVAILABLE when no related-market data is supplied', () => {
    const result = service.analyze();

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.relationships).toEqual([]);
    expect(result.warnings).toContain('No related-market data was supplied.');
  });
});
