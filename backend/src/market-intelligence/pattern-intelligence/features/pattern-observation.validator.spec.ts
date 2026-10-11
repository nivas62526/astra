import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PatternObservation,
  PatternTechnicalEvidence,
} from './pattern-feature.types';

import {
  PatternObservationError,
  assertValidPatternObservation,
  validatePatternObservation,
} from './pattern-observation.validator';

function buildObservation(
  overrides: Record<string, unknown> = {},
): PatternObservation {
  return {
    contractVersion:
      PATTERN_FEATURE_CONTRACT_VERSION,

    identity: {
      symbol: 'RELIANCE',
      exchange: 'NSE',
      assetType: 'EQUITY',
      currency: 'INR',
      timeframe: '1D',
      timestamp:
        '2026-01-15T09:15:00.000Z',
      source: 'test',
    },

    currentPrice: 2500,

    marketState: {
      trend: 'BULLISH',
      momentum: 'NEUTRAL',
      volatility: 'NORMAL',
      volume: 'ACCUMULATION',
      structure: 'BULLISH',
      regime: 'TRENDING_BULLISH',
    },

    technicalEvidence:
      {} as PatternTechnicalEvidence,

    featureVector: {
      version:
        PATTERN_FEATURE_VECTOR_VERSION,
      names: [
        'trend',
        'momentum',
      ],
      values: [
        0.8,
        0.5,
      ],
      availability: [
        'AVAILABLE',
        'AVAILABLE',
      ],
    },

    quality: {
      score: 0.9,
      valid: true,
      issueCount: 0,
    },

    ...overrides,
  } as unknown as PatternObservation;
}

const codes = (
  observation: PatternObservation,
): string[] =>
  validatePatternObservation(
    observation,
  ).issues.map(
    (issue) => issue.code,
  );

describe('ASTRA 006A Pattern Observation Validator', () => {
  it('accepts a well-formed observation', () => {
    expect(
      validatePatternObservation(
        buildObservation(),
      ).valid,
    ).toBe(true);
  });

  it('accepts a null current price', () => {
    expect(
      validatePatternObservation(
        buildObservation({
          currentPrice: null,
        }),
      ).valid,
    ).toBe(true);
  });

  it('rejects a wrong contract version', () => {
    expect(
      codes(
        buildObservation({
          contractVersion: '999',
        }),
      ),
    ).toContain(
      'VERSION_MISMATCH',
    );
  });

  it('rejects invalid prices', () => {
    expect(
      codes(
        buildObservation({
          currentPrice: 0,
        }),
      ),
    ).toContain(
      'INVALID_FIELD',
    );

    expect(
      codes(
        buildObservation({
          currentPrice: Number.NaN,
        }),
      ),
    ).toContain(
      'INVALID_FIELD',
    );
  });

  it('rejects a non-ISO timestamp', () => {
    const base =
      buildObservation();

    const bad =
      buildObservation({
        identity: {
          ...base.identity,
          timestamp:
            '15/01/2026 09:15',
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'identity.timestamp',
    );
  });

  it('rejects an invalid timeframe', () => {
    const base =
      buildObservation();

    const bad =
      buildObservation({
        identity: {
          ...base.identity,
          timeframe: '1d',
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'identity.timeframe',
    );
  });

  it('rejects unknown market states', () => {
    const base =
      buildObservation();

    const bad =
      buildObservation({
        marketState: {
          ...base.marketState,
          trend: 'SIDEWAYS',
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'marketState.trend',
    );
  });

  it('rejects invalid quality values', () => {
    expect(
      codes(
        buildObservation({
          quality: {
            score: 1.2,
            valid: true,
            issueCount: 0,
          },
        }),
      ),
    ).toContain(
      'OUT_OF_RANGE',
    );

    expect(
      codes(
        buildObservation({
          quality: {
            score: 0.8,
            valid: true,
            issueCount: -1,
          },
        }),
      ),
    ).toContain(
      'INVALID_FIELD',
    );
  });

  it('surfaces feature-vector errors with a prefixed path', () => {
    const bad =
      buildObservation({
        featureVector: {
          version:
            PATTERN_FEATURE_VECTOR_VERSION,
          names: ['a'],
          values: [5],
        },
      });

    expect(
      validatePatternObservation(
        bad,
      ).issues.map(
        (issue) => issue.path,
      ),
    ).toContain(
      'featureVector.values[0]',
    );
  });

  it('detects direct look-ahead leakage', () => {
    const leaky =
      buildObservation({
        outcomeClass: 'POSITIVE',
      });

    const result =
      validatePatternObservation(
        leaky,
      );

    expect(result.valid).toBe(false);

    expect(
      result.issues,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'LOOKAHEAD_LEAK',
          path: 'outcomeClass',
        }),
      ]),
    );
  });

  it('detects nested look-ahead leakage', () => {
    const leaky =
      buildObservation({
        technicalEvidence: {
          priceTrend: {
            forwardReturnPercentage: 4.2,
          },
        },
      });

    const result =
      validatePatternObservation(
        leaky,
      );

    expect(result.valid).toBe(false);

    expect(
      result.issues,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'LOOKAHEAD_LEAK',
          path:
            'technicalEvidence.priceTrend.forwardReturnPercentage',
        }),
      ]),
    );
  });

  it('survives circular evidence references', () => {
    const evidence:
      Record<string, unknown> = {};

    evidence.self = evidence;

    expect(
      validatePatternObservation(
        buildObservation({
          technicalEvidence: evidence,
        }),
      ).valid,
    ).toBe(true);
  });

  it('throws a typed observation error when invalid', () => {
    expect(() =>
      assertValidPatternObservation(
        buildObservation({
          currentPrice: -1,
        }),
      ),
    ).toThrow(
      PatternObservationError,
    );
  });

  it('does not throw for a valid observation', () => {
    expect(() =>
      assertValidPatternObservation(
        buildObservation(),
      ),
    ).not.toThrow();
  });
});
