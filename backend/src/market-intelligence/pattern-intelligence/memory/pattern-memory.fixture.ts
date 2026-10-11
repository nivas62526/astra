import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PatternObservation,
} from '../features/pattern-feature.types';
import {
  PATTERN_FEATURE_NAMES,
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../features/pattern-feature.registry';

/** Minimal valid 006B observation for memory-layer tests. */
export function createPatternObservationFixture(
  overrides: Partial<PatternObservation> = {},
): PatternObservation {
  const base: PatternObservation = {
    contractVersion: PATTERN_FEATURE_CONTRACT_VERSION,
    metadata: {
      snapshotVersion: '006B-SNAPSHOT-1',
      contractVersion: PATTERN_FEATURE_CONTRACT_VERSION,
      vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
      featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
    },
    identity: {
      symbol: 'RELIANCE',
      exchange: 'NSE',
      assetType: 'EQUITY',
      currency: 'INR',
      timeframe: '5M',
      timestamp: '2026-10-04T10:15:00.000Z',
      source: 'fixture.market',
    },
    currentPrice: 2500,
    marketState: {
      trend: 'BULLISH',
      momentum: 'BULLISH',
      volatility: 'NORMAL',
      volume: 'ACCUMULATION',
      structure: 'BULLISH',
      regime: 'TRENDING_BULLISH',
    },
    semanticFingerprint: {
      trend: 'BULLISH',
      momentum: 'BULLISH',
      volatility: 'NORMAL',
      volume: 'ACCUMULATION',
      structure: 'BULLISH',
      regime: 'TRENDING_BULLISH',
      key: 'TREND=BULLISH|MOMENTUM=BULLISH|VOLATILITY=NORMAL|VOLUME=ACCUMULATION|STRUCTURE=BULLISH|REGIME=TRENDING_BULLISH',
    },
    technicalEvidence: {} as PatternObservation['technicalEvidence'],
    featureVector: {
      version: PATTERN_FEATURE_VECTOR_VERSION,
      names: [...PATTERN_FEATURE_NAMES],
      values: Array.from(
        { length: PATTERN_FEATURE_NAMES.length },
        (_, index) => index / (PATTERN_FEATURE_NAMES.length - 1),
      ),
      availability: Array.from(
        { length: PATTERN_FEATURE_NAMES.length },
        () => 'AVAILABLE',
      ),
    },
    quality: {
      score: 0.95,
      valid: true,
      issueCount: 0,
      featureCoverage: 1,
      missingFeatureCount: 0,
      invalidFeatureCount: 0,
      staleData: false,
      timeframeCoverage: 1,
    },
  };

  return {
    ...base,
    ...overrides,
    identity: {
      ...base.identity,
      ...overrides.identity,
    },
    metadata: {
      ...base.metadata,
      ...overrides.metadata,
    },
    quality: {
      ...base.quality,
      ...overrides.quality,
    },
    featureVector: overrides.featureVector ?? base.featureVector,
    semanticFingerprint:
      overrides.semanticFingerprint ?? base.semanticFingerprint,
  };
}
