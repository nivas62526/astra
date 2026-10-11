import {
  PATTERN_FEATURE_COUNT,
  PATTERN_FEATURE_NAMES,
  PATTERN_FEATURE_REGISTRY,
  PATTERN_FEATURE_REGISTRY_VERSION,
} from './pattern-feature.registry';

import { PatternSnapshotBuilder } from './pattern-snapshot.builder';
import {
  PatternObservationQuality,
  PatternSnapshotInput,
} from './pattern-snapshot.types';

describe('PatternSnapshotBuilder', () => {
  let builder: PatternSnapshotBuilder;

  const quality: PatternObservationQuality = {
    score: 0.92,
    valid: true,
    issueCount: 0,
    featureCoverage: 1,
    missingFeatureCount: 0,
    invalidFeatureCount: 0,
    staleData: false,
    timeframeCoverage: 1,
  };

  const input: PatternSnapshotInput = {
    identity: {
      symbol: 'TEST',
      exchange: 'NSE',
      assetType: 'EQUITY',
      currency: 'INR',
      timeframe: '15M',
      timestamp: '2026-10-02T10:00:00.000Z',
      source: 'TEST',
    },

    currentPrice: 250,

    marketRegime: {
      trend: 'BULLISH',
      volatility: 'NORMAL',
      regime: 'BULLISH_TREND',
      confidence: 80,
      evidence: {
        returnPercentage: 3.5,
        volatilityPercentage: 1.2,
        priceRangePercentage: 5.5,
        candleCount: 50,
      },
    },

    quality,

    technicalEvidence: {
      priceTrend: {
        returns: {
          absoluteChange: 7.5,
          percentageChange: 3.0,
          logReturn: 0.02956,
        },
        trend: {
          sma: {
            20: 245,
            50: 240,
            100: 230,
            200: 220,
          },
          ema: {
            20: 246,
            50: 241,
            100: 232,
            200: 222,
          },
          wma: {
            20: 244,
            50: 239,
            100: 231,
            200: 221,
          },
          vwap: 247,
        },
      },

      momentum: {
        rsi: {
          period: 14,
          value: 65,
          zone: 'NEUTRAL',
          direction: 'BULLISH',
        },
        stochastic: {
          kPeriod: 14,
          dPeriod: 3,
          k: 70,
          d: 65,
          zone: 'NEUTRAL',
        },
        williamsR: {
          period: 14,
          value: -30,
          zone: 'NEUTRAL',
        },
        roc: {
          period: 12,
          value: 4,
          direction: 'BULLISH',
        },
        cci: {
          period: 20,
          value: 100,
          zone: 'OVERBOUGHT',
        },
        momentum: {
          period: 10,
          value: 5,
          direction: 'BULLISH',
        },
      },

      volatility: {
        zone: 'NORMAL',
        atr: {
          period: 14,
          value: 3.5,
          trueRange: 4,
        },
        bollinger: {
          period: 20,
          standardDeviations: 2,
          middle: 245,
          upper: 255,
          lower: 235,
          percentB: 0.75,
          bandwidth: 0.08,
        },
        historical: {
          period: 20,
          value: 18,
          annualized: true,
        },
      },

      volume: {
        volumeSma: {
          period: 20,
          value: 100000,
        },
        relativeVolume: {
          period: 20,
          value: 1.4,
          direction: 'INCREASING',
        },
        obv: {
          value: 500000,
          direction: 'INCREASING',
        },
        mfi: {
          period: 14,
          value: 65,
          flow: 'ACCUMULATION',
        },
        cmf: {
          period: 20,
          value: 0.25,
          flow: 'ACCUMULATION',
        },
        divergence: {
          detected: true,
          direction: 'BULLISH',
          strength: 0.8,
        },
      },

      supportResistance: {
        interval: '15M',
        currentPrice: 250,
        levels: [],
        supportLevels: [
          {
            type: 'SUPPORT',
            price: 245,
            strength: 0.8,
            touches: 3,
            source: 'SWING',
            distanceFromPricePercentage: 2,
            broken: false,
          },
        ],
        resistanceLevels: [
          {
            type: 'RESISTANCE',
            price: 260,
            strength: 0.7,
            touches: 2,
            source: 'SWING',
            distanceFromPricePercentage: 4,
            broken: false,
          },
        ],
        zones: [],
        pivots: null,
        breakout: {
          direction: 'NONE',
          level: null,
          percentageBeyondLevel: 0,
          confirmed: false,
        },
        strongestSupport: {
          type: 'SUPPORT',
          price: 245,
          strength: 0.8,
          touches: 3,
          source: 'SWING',
          distanceFromPricePercentage: 2,
          broken: false,
        },
        strongestResistance: {
          type: 'RESISTANCE',
          price: 260,
          strength: 0.7,
          touches: 2,
          source: 'SWING',
          distanceFromPricePercentage: 4,
          broken: false,
        },
        confidence: 0.85,
      },

      fibonacci: {
        currentPrice: 250,
        swing: {} as any,
        retracement: {} as any,
        extension: {} as any,
        projection: {} as any,
        zones: {} as any,
        confluence: {} as any,
        mtf: {} as any,
        directionalBias: 'BULLISH',
        strongestLevel: {
          source: 'RETRACEMENT',
          ratio: 0.618,
          label: '61.8%',
          price: 248,
          relevance: 0.9,
          distanceFromPricePercentage: 0.8,
          state: 'ACTIVE',
        },
        strongestZone: {} as any,
        strongestConfluence: {} as any,
        strongestMtfAlignment: {} as any,
        nearestZone: {} as any,
        nearestConfluence: {} as any,
        nearestMtfAlignment: {} as any,
        currentPriceInteraction: {} as any,
        evidence: [],
        componentConfidence: {
          swing: 0.8,
          retracement: 0.9,
          extension: 0.7,
          projection: 0.7,
          zones: 0.8,
          confluence: 0.85,
          mtf: 0.8,
        },
        confidence: 0.85,
      },

      candlestick: {
        interval: '15M',
        timestamp: '2026-10-02T10:00:00.000Z',
        anatomy: {
          timestamp: '2026-10-02T10:00:00.000Z',
          open: 248,
          high: 252,
          low: 247,
          close: 250,
          range: 5,
          body: 2,
          bodyPercent: 40,
          upperWick: 2,
          lowerWick: 1,
          direction: 'BULLISH',
        },
        patterns: [],
        strongestPattern: {
          pattern: 'HAMMER',
          direction: 'BULLISH',
          strength: 'STRONG',
          relevance: 'REVERSAL',
          timestamp: '2026-10-02T10:00:00.000Z',
          evidence: [],
          confidence: 0.9,
        },
        direction: 'BULLISH',
        strength: 'STRONG',
        relevance: 'REVERSAL',
        evidence: [],
        confidence: 0.9,
        candleCount: 50,
        status: 'ANALYZED',
      },

      chartPattern: {
        interval: '15M',
        timestamp: '2026-10-02T10:00:00.000Z',
        patterns: [],
        strongestPattern: {
          pattern: 'ASCENDING_TRIANGLE',
          direction: 'BULLISH',
          status: 'CONFIRMED',
          strength: 'STRONG',
          confidence: 0.85,
          timestamp: '2026-10-02T10:00:00.000Z',
          evidence: [],
          keyLevels: {
            support: 245,
            resistance: 260,
            neckline: 260,
          },
        },
        direction: 'BULLISH',
        strength: 'STRONG',
        confidence: 0.85,
        candleCount: 50,
        status: 'ANALYZED',
      },

      marketStructure: {
        interval: '15M',
        timestamp: '2026-10-02T10:00:00.000Z',
        status: 'ANALYZED',
        bias: 'BULLISH',
        swingPoints: [],
        higherHighs: [],
        higherLows: [],
        lowerHighs: [],
        lowerLows: [],
        latestEvent: null,
        events: [],
        confidence: 0.9,
        evidence: [],
      },

      multiTimeframe: {
        intervals: ['5M', '15M', '1H'],
        analyses: [],
        alignment: [],
        confluence: {
          state: 'ALIGNED',
          dominantTrend: 'BULLISH',
          agreementScore: 0.9,
          weightedAgreementScore: 0.88,
          bullishTimeframes: ['5M', '15M', '1H'],
          bearishTimeframes: [],
          neutralTimeframes: [],
          conflicts: [],
        },
      },

      technicalConfluence: {
        currentPrice: 250,
        dominantDirection: 'BULLISH',
        strength: 'STRONG',
        score: 0.88,
        agreementScore: 0.9,
        confidence: 0.9,
        bullishSources: [],
        bearishSources: [],
        neutralSources: [],
        signals: [],
        conflicts: [],
        evidence: [],
        status: 'ANALYZED',
      },
    },
  };

  beforeEach(() => {
    builder = new PatternSnapshotBuilder();
  });

  it('should build a valid PatternObservation', () => {
    const result = builder.build(input);

    expect(result.contractVersion).toBe('006A-1.0');
    expect(result.identity).toEqual(input.identity);
    expect(result.currentPrice).toBe(250);
    expect(result.quality).toEqual({
      ...quality,
      issueCount: 5,
      featureCoverage: 50 / 55,
      missingFeatureCount: 5,
      invalidFeatureCount: 0,
      valid: true,
    });
    expect(result.technicalEvidence).toBe(input.technicalEvidence);
  });

  it('should build a 55-feature vector with matching names and values', () => {
    const result = builder.build(input);

    expect(result.featureVector.version).toBe('006A-VECTOR-1');
    expect(result.featureVector.names).toHaveLength(55);
    expect(result.featureVector.values).toHaveLength(55);

    expect(result.featureVector.names.length).toBe(
      result.featureVector.values.length,
    );
  });

  it('should keep every feature value finite and normalized', () => {
    const result = builder.build(input);

    for (const value of result.featureVector.values) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('should correctly derive market state', () => {
    const result = builder.build(input);

    expect(result.marketState.trend).toBe('BULLISH');
    expect(result.marketState.momentum).toBe('BULLISH');
    expect(result.marketState.volatility).toBe('NORMAL');
    expect(result.marketState.volume).toBe('ACCUMULATION');
    expect(result.marketState.structure).toBe('BULLISH');
    expect(result.marketState.regime).toBe('TRENDING_BULLISH');
  });

  it('should aggregate observation quality from feature availability', () => {
    const result = builder.build(input);

    expect(result.quality.score).toBe(0.92);
    expect(result.quality.valid).toBe(true);
    expect(result.quality.issueCount).toBe(5);
    expect(result.quality.missingFeatureCount).toBe(5);
    expect(result.quality.invalidFeatureCount).toBe(0);
    expect(result.quality.featureCoverage).toBe(50 / 55);
  });

  it('should not introduce future-derived fields into the observation', () => {
    const result = builder.build(input);

    const observation =
      result as unknown as Record<string, unknown>;

    expect(observation).not.toHaveProperty(
      'forwardReturnPercentage',
    );

    expect(observation).not.toHaveProperty(
      'maxFavorableExcursionPercentage',
    );

    expect(observation).not.toHaveProperty(
      'maxAdverseExcursionPercentage',
    );

    expect(observation).not.toHaveProperty(
      'outcomeClass',
    );
  });

  it('should produce deterministic output for identical input', () => {
    const first = builder.build(input);
    const second = builder.build(input);

    expect(second).toEqual(first);
  });

  // ==========================================================
  // 006B FINAL CONTRACT TESTS Ã¢â‚¬â€ SCOPE 7Ã¢â‚¬â€œ16
  // ==========================================================

  const finalCloneInput = (): PatternSnapshotInput => {
    const clone = (globalThis as any).structuredClone;

    return typeof clone === 'function'
      ? clone(input)
      : JSON.parse(JSON.stringify(input));
  };

  const inputFeatureIndex = (
    name: string,
    result: ReturnType<PatternSnapshotBuilder['build']>,
  ): number => {
    const index = result.featureVector.names.indexOf(name);

    expect(index).toBeGreaterThanOrEqual(0);

    return index;
  };

  // ----------------------------------------------------------
  // 7. Availability
  // ----------------------------------------------------------

  it('should expose availability for every canonical feature', () => {
    const result = builder.build(input);

    expect(result.featureVector.availability)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    for (const state of result.featureVector.availability) {
      expect([
        'AVAILABLE',
        'MISSING',
        'INVALID',
      ]).toContain(state);
    }
  });

  // ----------------------------------------------------------
  // 8. Missing vs Invalid
  // ----------------------------------------------------------

  it('should distinguish missing and invalid feature sources', () => {
    const missing = finalCloneInput() as any;
    missing.technicalEvidence.momentum.rsi.value = null;

    const invalid = finalCloneInput() as any;
    invalid.technicalEvidence.momentum.rsi.value = Number.NaN;

    const missingResult = builder.build(missing);
    const invalidResult = builder.build(invalid);

    const index =
      inputFeatureIndex(
        'momentum.rsi',
        missingResult,
      );

    expect(
      missingResult.featureVector.availability[index],
    ).toBe('MISSING');

    expect(
      invalidResult.featureVector.availability[index],
    ).toBe('INVALID');

    expect(
      Number.isFinite(
        missingResult.featureVector.values[index],
      ),
    ).toBe(true);

    expect(
      Number.isFinite(
        invalidResult.featureVector.values[index],
      ),
    ).toBe(true);
  });

  // ----------------------------------------------------------
  // 9. Missing feature accounting
  // ----------------------------------------------------------

  it('should aggregate missing and invalid feature counts', () => {
    const result = builder.build(input);

    const missingCount =
      result.featureVector.availability
        .filter((x) => x === 'MISSING')
        .length;

    const invalidCount =
      result.featureVector.availability
        .filter((x) => x === 'INVALID')
        .length;

    expect(result.quality.missingFeatureCount)
      .toBe(missingCount);

    expect(result.quality.invalidFeatureCount)
      .toBe(invalidCount);

    expect(result.quality.issueCount)
      .toBe(missingCount + invalidCount);
  });

  // ----------------------------------------------------------
  // 10. Coverage
  // ----------------------------------------------------------

  it('should keep feature coverage inside [0,1]', () => {
    const result = builder.build(input);

    expect(result.quality.featureCoverage)
      .toBeGreaterThanOrEqual(0);

    expect(result.quality.featureCoverage)
      .toBeLessThanOrEqual(1);
  });

  it('should not increase coverage when a feature becomes unavailable', () => {
    const base = builder.build(input);

    const missing = finalCloneInput() as any;
    missing.technicalEvidence.momentum.rsi.value = null;

    const invalid = finalCloneInput() as any;
    invalid.technicalEvidence.momentum.rsi.value = Number.NaN;

    expect(
      builder.build(missing).quality.featureCoverage,
    ).toBeLessThanOrEqual(
      base.quality.featureCoverage,
    );

    expect(
      builder.build(invalid).quality.featureCoverage,
    ).toBeLessThanOrEqual(
      base.quality.featureCoverage,
    );
  });

  // ----------------------------------------------------------
  // 11. Stale data
  // ----------------------------------------------------------

  it('should propagate staleData and invalidate the observation', () => {
    const changed = finalCloneInput() as any;

    changed.quality.staleData = true;

    const result = builder.build(changed);

    expect(result.quality.staleData)
      .toBe(true);

    expect(result.quality.valid)
      .toBe(false);
  });

  // ----------------------------------------------------------
  // 12. Vector invariants
  // ----------------------------------------------------------

  it('should enforce vector name/value/availability alignment', () => {
    const result = builder.build(input);

    expect(result.featureVector.names)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    expect(result.featureVector.values)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    expect(result.featureVector.availability)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    expect(result.featureVector.names)
      .toEqual(
        PATTERN_FEATURE_REGISTRY.map(
          (feature) => feature.id,
        ),
      );

    for (
      let index = 0;
      index < PATTERN_FEATURE_COUNT;
      index++
    ) {
      const value =
        result.featureVector.values[index];

      expect(Number.isFinite(value))
        .toBe(true);

      expect(value)
        .toBeGreaterThanOrEqual(0);

      expect(value)
        .toBeLessThanOrEqual(1);
    }
  });

  // ----------------------------------------------------------
  // 13. Semantic fingerprint
  // ----------------------------------------------------------

  it('should expose a deterministic semantic fingerprint', () => {
    const result = builder.build(input);

    expect(result.semanticFingerprint)
      .toBeTruthy();

    expect(result.semanticFingerprint.trend)
      .toBe(result.marketState.trend);

    expect(result.semanticFingerprint.momentum)
      .toBe(result.marketState.momentum);

    expect(result.semanticFingerprint.volatility)
      .toBe(result.marketState.volatility);

    expect(result.semanticFingerprint.volume)
      .toBe(result.marketState.volume);

    expect(result.semanticFingerprint.structure)
      .toBe(result.marketState.structure);

    expect(result.semanticFingerprint.regime)
      .toBe(result.marketState.regime);

    expect(result.semanticFingerprint.key)
      .toContain(
        `TREND=${result.marketState.trend}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `MOMENTUM=${result.marketState.momentum}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `VOLATILITY=${result.marketState.volatility}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `VOLUME=${result.marketState.volume}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `STRUCTURE=${result.marketState.structure}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `REGIME=${result.marketState.regime}`,
      );
  });

  // ----------------------------------------------------------
  // 14. Semantic fingerprint determinism
  // ----------------------------------------------------------

  it('should keep semantic fingerprint ordering deterministic', () => {
    const first =
      builder.build(input).semanticFingerprint;

    const second =
      builder.build(input).semanticFingerprint;

    expect(first)
      .toEqual(second);

    expect(first.key.split('|').map(
      (part) => part.split('=')[0],
    )).toEqual([
      'TREND',
      'MOMENTUM',
      'VOLATILITY',
      'VOLUME',
      'STRUCTURE',
      'REGIME',
    ]);
  });

  it('should change semantic fingerprint when market state changes', () => {
    const changed = finalCloneInput();

    changed.technicalEvidence.momentum.rsi.value = 20;
    changed.technicalEvidence.momentum.rsi.zone = 'OVERSOLD';
    changed.technicalEvidence.momentum.rsi.direction = 'BEARISH';

    const baseResult =
      builder.build(input);

    const changedResult =
      builder.build(changed);

    expect(
      changedResult.semanticFingerprint.key,
    ).not.toBe(
      baseResult.semanticFingerprint.key,
    );
  });

  // ----------------------------------------------------------
  // 15. Registry consistency
  // ----------------------------------------------------------

  it('should keep registry names canonical and ordered', () => {
    const result = builder.build(input);

    expect(
      result.featureVector.names,
    ).toEqual(PATTERN_FEATURE_NAMES);

    expect(
      result.featureVector.names,
    ).toEqual(
      PATTERN_FEATURE_REGISTRY.map(
        (feature) => feature.id,
      ),
    );
  });

  it('should preserve registry version metadata', () => {
    const result = builder.build(input);

    expect(
      result.metadata.featureVocabularyVersion,
    ).toBe(
      PATTERN_FEATURE_REGISTRY_VERSION,
    );
  });

  // ----------------------------------------------------------
  // 16. Hostile-input / fuzz boundary
  // ----------------------------------------------------------

  it('should remain finite and normalized for hostile numeric inputs', () => {
    const hostileValues = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      0,
      -0,
      -1,
      1,
      1e9,
      -1e9,
      Number.MAX_VALUE,
      Number.MIN_VALUE,
    ];

    for (const hostile of hostileValues) {
      const changed = finalCloneInput() as any;

      changed.technicalEvidence.momentum.rsi.value =
        hostile;

      const result =
        builder.build(changed);

      const index =
        inputFeatureIndex(
          'momentum.rsi',
          result,
        );

      const value =
        result.featureVector.values[index];

      expect(Number.isFinite(value))
        .toBe(true);

      expect(value)
        .toBeGreaterThanOrEqual(0);

      expect(value)
        .toBeLessThanOrEqual(1);
    }
  });

  it('should not mutate the original input object', () => {
    const before =
      JSON.stringify(input);

    builder.build(input);

    const after =
      JSON.stringify(input);

    expect(after)
      .toBe(before);
  });

  it('should produce deterministic JSON output for identical input', () => {
    const first =
      JSON.stringify(builder.build(input));

    const second =
      JSON.stringify(builder.build(input));

    expect(first)
      .toBe(second);
  });

  // ----------------------------------------------------------
  // Future-information boundary
  // ----------------------------------------------------------

  it('should never introduce future-derived fields', () => {
    const result =
      builder.build(input);

    const serialized =
      JSON.stringify(result);

    const forbiddenFields = [
      'forwardReturnPercentage',
      'maxFavorableExcursionPercentage',
      'maxAdverseExcursionPercentage',
      'outcomeClass',
      'futureReturn',
      'futurePrice',
    ];

    for (const field of forbiddenFields) {
      expect(serialized)
        .not.toContain(`"${field}"`);
    }
  });
});


