import {
  PATTERN_FEATURE_REGISTRY,
  PATTERN_FEATURE_REGISTRY_VERSION,
} from './pattern-feature.registry';

describe('Pattern Feature Registry', () => {
  it('contains exactly 55 canonical features', () => {
    expect(PATTERN_FEATURE_REGISTRY).toHaveLength(55);
  });

  it('uses contiguous indexes from 0 to 54', () => {
    expect(
      PATTERN_FEATURE_REGISTRY.map((feature) => feature.index),
    ).toEqual(Array.from({ length: 55 }, (_, index) => index));
  });

  it('contains unique feature IDs', () => {
    const ids = PATTERN_FEATURE_REGISTRY.map((feature) => feature.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('contains normalized ranges from 0 to 1', () => {
    for (const feature of PATTERN_FEATURE_REGISTRY) {
      expect(feature.normalizedRange).toEqual([0, 1]);
    }
  });

  it('has valid canonical metadata', () => {
    for (const feature of PATTERN_FEATURE_REGISTRY) {
      expect(feature.id.trim().length).toBeGreaterThan(0);
      expect(feature.group).toBeDefined();
      expect(feature.kind).toBeDefined();
      expect(feature.source.trim().length).toBeGreaterThan(0);
      expect(feature.description.trim().length).toBeGreaterThan(0);
    }
  });

  it('uses only supported feature kinds', () => {
    for (const feature of PATTERN_FEATURE_REGISTRY) {
      expect(['CONTINUOUS', 'BINARY']).toContain(feature.kind);
    }
  });

  it('uses the expected stable registry version', () => {
    expect(PATTERN_FEATURE_REGISTRY_VERSION).toBe(
      '006B-FEATURE-REGISTRY-1',
    );
  });

  it('preserves the canonical feature order', () => {
    expect(
      PATTERN_FEATURE_REGISTRY.map((feature) => feature.id),
    ).toEqual([
      'price.returnPercentage',
      'price.logReturn',
      'price.smaAlignment',
      'price.emaAlignment',
      'price.wmaAlignment',
      'price.vwapAlignment',
      'momentum.rsi',
      'momentum.stochasticK',
      'momentum.stochasticD',
      'momentum.williamsR',
      'momentum.roc',
      'momentum.cci',
      'momentum.momentum',
      'volatility.atrRelativeToPrice',
      'volatility.bollingerPercentB',
      'volatility.bollingerBandwidth',
      'volatility.historical',
      'volume.relativeVolume',
      'volume.mfi',
      'volume.cmf',
      'volume.divergenceStrength',
      'volume.divergenceDetected',
      'supportResistance.confidence',
      'supportResistance.nearestSupport',
      'supportResistance.nearestResistance',
      'supportResistance.breakoutStrength',
      'supportResistance.breakoutConfirmed',
      'fibonacci.confidence',
      'fibonacci.strongestLevelRelevance',
      'fibonacci.strongestLevelDistance',
      'fibonacci.strongestZoneStrength',
      'fibonacci.strongestConfluenceStrength',
      'fibonacci.mtfAlignment',
      'candlestick.confidence',
      'candlestick.bodyPercent',
      'candlestick.patternPresent',
      'candlestick.patternConfidence',
      'candlestick.patternStrength',
      'chartPattern.confidence',
      'chartPattern.patternPresent',
      'chartPattern.patternStrength',
      'marketStructure.confidence',
      'marketStructure.eventPresent',
      'multiTimeframe.agreement',
      'multiTimeframe.weightedAgreement',
      'multiTimeframe.timeframeCoverage',
      'technicalConfluence.score',
      'technicalConfluence.agreement',
      'technicalConfluence.confidence',
      'technicalConfluence.conflictSeverity',
      'regime.confidence',
      'regime.returnPercentage',
      'regime.volatilityPercentage',
      'regime.priceRangePercentage',
      'quality.score',
    ]);
  });
});
