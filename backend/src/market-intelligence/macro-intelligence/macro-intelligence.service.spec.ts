import { MacroDataInput, MacroIndicator } from './macro-intelligence.types';
import { MacroIntelligenceService } from './macro-intelligence.service';

describe('MacroIntelligenceService', () => {
  const service = new MacroIntelligenceService();
  const asOf = '2026-10-11T00:00:00.000Z';
  const indicator = (
    id: string,
    category: MacroIndicator['category'],
    value: number,
    observationDate: string,
    name = category,
  ): MacroIndicator => ({
    id,
    name,
    category,
    value,
    unit: '%',
    observationDate,
    publishedAt: '2026-10-01T00:00:00.000Z',
    source: 'Official Statistics Office',
  });

  const completeInput: MacroDataInput = {
    country: 'IN',
    asOf,
    indicators: [
      indicator('cpi-1', 'INFLATION', 4.5, '2026-08-01T00:00:00.000Z', 'CPI'),
      indicator('cpi-2', 'INFLATION', 4.8, '2026-09-01T00:00:00.000Z', 'CPI'),
      indicator(
        'rate-1',
        'INTEREST_RATE',
        6.0,
        '2026-07-01T00:00:00.000Z',
        'Policy Rate',
      ),
      indicator(
        'rate-2',
        'INTEREST_RATE',
        6.25,
        '2026-09-01T00:00:00.000Z',
        'Policy Rate',
      ),
      indicator(
        'gdp-1',
        'GROWTH',
        6.0,
        '2026-07-01T00:00:00.000Z',
        'GDP Growth',
      ),
      indicator(
        'gdp-2',
        'GROWTH',
        6.4,
        '2026-09-01T00:00:00.000Z',
        'GDP Growth',
      ),
      indicator(
        'employment-1',
        'EMPLOYMENT',
        95,
        '2026-09-01T00:00:00.000Z',
        'Employment Rate',
      ),
    ],
  };

  it('returns structured evidence and concurrent macro regimes for valid inputs', () => {
    const result = service.analyze(completeInput);

    expect(result).toMatchObject({
      version: 'MACRO-INTELLIGENCE-1.0',
      availability: 'AVAILABLE',
      country: 'IN',
      indicatorsAnalyzed: 7,
    });
    expect(result.regimes).toEqual(
      expect.arrayContaining(['INFLATIONARY', 'TIGHTENING', 'GROWTH', 'MIXED']),
    );
    expect(result.evidence[0]).toMatchObject({
      indicatorId: 'cpi-1',
      freshness: 'FRESH',
      source: 'Official Statistics Office',
    });
  });

  it('returns UNAVAILABLE when macro data is not supplied', () => {
    const result = service.analyze();

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.country).toBeNull();
    expect(result.missingInputs).toContain('macroData');
  });

  it('handles an empty indicator list safely', () => {
    const result = service.analyze({ country: 'IN', indicators: [] });

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.indicatorsAnalyzed).toBe(0);
    expect(result.evidence).toEqual([]);
  });

  it('marks partial coverage as PARTIAL without inventing missing indicators', () => {
    const result = service.analyze({
      country: 'IN',
      asOf,
      indicators: [completeInput.indicators[0]],
    });

    expect(result.availability).toBe('PARTIAL');
    expect(result.missingInputs).toEqual(
      expect.arrayContaining([
        'indicator:INTEREST_RATE',
        'indicator:GROWTH',
        'indicator:EMPLOYMENT',
      ]),
    );
    expect(result.regimes).toEqual(['UNKNOWN']);
    expect(result.notes).toContain(
      'INFLATION has insufficient comparable history to establish a trend.',
    );
  });

  it('rejects invalid numerical values while retaining valid evidence', () => {
    const result = service.analyze({
      ...completeInput,
      indicators: [
        ...completeInput.indicators,
        {
          ...completeInput.indicators[0],
          id: 'invalid-value',
          value: Number.NaN,
        },
      ],
    });

    expect(result.availability).toBe('PARTIAL');
    expect(result.indicatorsAnalyzed).toBe(7);
    expect(result.notes).toContain(
      'Indicator invalid-value has an invalid numerical value.',
    );
    expect(
      result.evidence.every((evidence) => Number.isFinite(evidence.value)),
    ).toBe(true);
  });

  it('reports stale observations explicitly', () => {
    const result = service.analyze({
      ...completeInput,
      indicators: completeInput.indicators.map((item) => ({
        ...item,
        observationDate: '2025-01-01T00:00:00.000Z',
        publishedAt: '2025-01-02T00:00:00.000Z',
      })),
    });

    expect(result.availability).toBe('PARTIAL');
    expect(
      result.evidence.every((evidence) => evidence.freshness === 'STALE'),
    ).toBe(true);
    expect(result.notes).toContain(
      'Some macro observations are stale for their publication schedule.',
    );
  });

  it('retains inflation and policy evidence together rather than choosing one regime', () => {
    const result = service.analyze(completeInput);

    expect(result.regimes).toEqual(
      expect.arrayContaining(['INFLATIONARY', 'TIGHTENING']),
    );
    expect(
      result.evidence.filter((evidence) => evidence.category === 'INFLATION'),
    ).toHaveLength(2);
    expect(
      result.evidence.filter(
        (evidence) => evidence.category === 'INTEREST_RATE',
      ),
    ).toHaveLength(2);
  });

  it('records missing source metadata as a validation issue', () => {
    const result = service.analyze({
      country: 'IN',
      asOf,
      indicators: [
        {
          ...completeInput.indicators[0],
          source: ' ',
        },
      ],
    });

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.notes).toContain(
      'Indicator cpi-1 is missing required metadata.',
    );
  });
});
