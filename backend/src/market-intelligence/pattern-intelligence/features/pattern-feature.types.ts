import {
  MarketAssetType,
  MarketDataInterval,
} from '../../domain/market.types';

import {
  PriceTrendFeatures,
} from '../../technical/price/price-trend.types';

import {
  MomentumFeatures,
} from '../../technical/momentum/momentum.types';

import {
  VolatilityFeatures,
} from '../../technical/volatility/volatility.types';

import {
  VolumeFeatures,
} from '../../technical/volume/volume.types';

import {
  SupportResistanceFeatures,
} from '../../technical/support-resistance/support-resistance.types';

import {
  FibonacciIntelligenceResult,
} from '../../technical/fibonacci/intelligence/fibonacci-intelligence.types';

import {
  CandlestickIntelligenceResult,
} from '../../technical/candlestick/candlestick.types';

import {
  ChartPatternIntelligenceResult,
} from '../../technical/chart-pattern/chart-pattern.types';

import {
  MarketStructureResult,
} from '../../technical/market-structure/market-structure.types';

import {
  MultiTimeframeResult,
} from '../../technical/multi-timeframe/multi-timeframe.types';

import {
  TechnicalConfluenceResult,
} from '../../technical/confluence/technical-confluence.types';

/**
 * ASTRA 006A — Pattern Feature Contract
 *
 * This contract represents information available AT observation time.
 *
 * CRITICAL TEMPORAL RULE:
 * PatternObservation MUST NOT contain future-derived information.
 *
 * Future outcomes are represented separately by PatternOutcome and are
 * attached only during dataset/label generation.
 */

export const PATTERN_FEATURE_CONTRACT_VERSION = '006A-1.0';

export const PATTERN_FEATURE_VECTOR_VERSION = '006A-VECTOR-1';

/**
 * ASTRA 006B Pattern Snapshot version.
 *
 * This identifies the snapshot-building format independently
 * from the underlying 006A feature contract.
 */
export const PATTERN_SNAPSHOT_VERSION = '006B-SNAPSHOT-1';

/**
 * Metadata describing how a pattern snapshot was produced.
 *
 * This contains observation-time provenance only.
 *
 * CRITICAL TEMPORAL RULE:
 * PatternSnapshotMetadata MUST NOT contain future-derived information.
 */
export interface PatternSnapshotMetadata {
  /**
   * Version of the 006B snapshot format.
   */
  readonly snapshotVersion: typeof PATTERN_SNAPSHOT_VERSION;

  /**
   * Version of the underlying 006A pattern feature contract.
   */
  readonly contractVersion: typeof PATTERN_FEATURE_CONTRACT_VERSION;

  /**
   * Version of the numerical feature vector representation.
   */
  readonly vectorVersion: typeof PATTERN_FEATURE_VECTOR_VERSION;

  /**
   * Version of the canonical feature vocabulary/registry.
   */
  readonly featureVocabularyVersion: string;
}

export const PATTERN_TREND_STATES = [
  'BULLISH',
  'BEARISH',
  'NEUTRAL',
] as const;

export const PATTERN_MOMENTUM_STATES = [
  'BULLISH',
  'BEARISH',
  'NEUTRAL',
  'OVERSOLD',
  'OVERBOUGHT',
] as const;

export const PATTERN_VOLATILITY_STATES = [
  'LOW',
  'NORMAL',
  'HIGH',
  'UNKNOWN',
] as const;

export const PATTERN_VOLUME_STATES = [
  'ACCUMULATION',
  'DISTRIBUTION',
  'NEUTRAL',
  'UNKNOWN',
] as const;

export const PATTERN_STRUCTURE_STATES = [
  'BULLISH',
  'BEARISH',
  'RANGE',
  'TRANSITION',
  'UNKNOWN',
] as const;

export const PATTERN_REGIME_STATES = [
  'TRENDING_BULLISH',
  'TRENDING_BEARISH',
  'RANGE',
  'HIGH_VOLATILITY',
  'LOW_VOLATILITY',
  'TRANSITION',
  'UNKNOWN',
] as const;

export const PATTERN_OUTCOME_CLASSES = [
  'POSITIVE',
  'NEGATIVE',
  'NEUTRAL',
  'UNRESOLVED',
] as const;

export const PATTERN_TIMEFRAMES = [
  'TICK',
  '1M',
  '5M',
  '15M',
  '30M',
  '1H',
  '1D',
  '1W',
] as const;

export type PatternTrendState =
  (typeof PATTERN_TREND_STATES)[number];

export type PatternMomentumState =
  (typeof PATTERN_MOMENTUM_STATES)[number];

export type PatternVolatilityState =
  (typeof PATTERN_VOLATILITY_STATES)[number];

export type PatternVolumeState =
  (typeof PATTERN_VOLUME_STATES)[number];

export type PatternStructureState =
  (typeof PATTERN_STRUCTURE_STATES)[number];

export type PatternRegimeState =
  (typeof PATTERN_REGIME_STATES)[number];

export type PatternOutcomeClass =
  (typeof PATTERN_OUTCOME_CLASSES)[number];

export type PatternTimeframe =
  (typeof PATTERN_TIMEFRAMES)[number];

export interface PatternObservationIdentity {
  readonly symbol: string;
  readonly exchange: string;
  readonly assetType: MarketAssetType;
  readonly currency: string;

  /**
   * Canonical ASTRA market interval.
   * Must match MarketDataInterval exactly.
   */
  readonly timeframe: MarketDataInterval;

  /**
   * ISO-8601 timestamp of the bar/observation point.
   */
  readonly timestamp: string;

  /**
   * Data source/provider identifier.
   */
  readonly source: string;
}

export interface PatternMarketState {
  readonly trend: PatternTrendState;
  readonly momentum: PatternMomentumState;
  readonly volatility: PatternVolatilityState;
  readonly volume: PatternVolumeState;
  readonly structure: PatternStructureState;
  readonly regime: PatternRegimeState;
}

/**
 * Raw deterministic evidence from ASTRA 005A–005K.
 *
 * 006 does not replace, retrain, or modify these engines.
 */
export interface PatternTechnicalEvidence {
  readonly priceTrend: PriceTrendFeatures;
  readonly momentum: MomentumFeatures;
  readonly volatility: VolatilityFeatures;
  readonly volume: VolumeFeatures;
  readonly supportResistance: SupportResistanceFeatures;
  readonly fibonacci: FibonacciIntelligenceResult;
  readonly candlestick: CandlestickIntelligenceResult;
  readonly chartPattern: ChartPatternIntelligenceResult;
  readonly marketStructure: MarketStructureResult;
  readonly multiTimeframe: MultiTimeframeResult;
  readonly technicalConfluence: TechnicalConfluenceResult;
}

/**
 * Availability state of an individual pattern feature.
 *
 * AVAILABLE:
 *   The source value was present and usable.
 *
 * MISSING:
 *   The source value was not available at observation time.
 *
 * INVALID:
 *   The source value existed but was unusable
 *   (for example NaN, Infinity, malformed, etc.).
 *
 * These states are intentionally separate from the numerical
 * feature value. A normalized value such as 0, 0.5, or 1 is
 * NEVER interpreted as missing by itself.
 */
export const PATTERN_FEATURE_AVAILABILITY_STATES = [
  'AVAILABLE',
  'MISSING',
  'INVALID',
] as const;

export type PatternFeatureAvailability =
  (typeof PATTERN_FEATURE_AVAILABILITY_STATES)[number];

/**
 * Stable numerical representation consumed by later
 * dataset / memory / ML stages.
 *
 * All arrays are aligned by index:
 *
 * names[i]
 * values[i]
 * availability[i]
 *
 * describe the same canonical feature.
 */
export interface PatternFeatureVector {
  readonly version: typeof PATTERN_FEATURE_VECTOR_VERSION;
  readonly names: readonly string[];
  readonly values: readonly number[];
  readonly availability: readonly PatternFeatureAvailability[];
}

/**
 * Quality information attached to an observation.
 *
 * Quality describes the state of the observation at observation time.
 * It must never depend on future market outcomes.
 */
export interface PatternObservationQuality {
  /**
   * Overall normalized observation quality.
   *
   * 0 = unusable.
   * 1 = highest quality.
   */
  readonly score: number;

  /**
   * Whether the observation is usable for downstream
   * pattern-memory and dataset generation.
   */
  readonly valid: boolean;

  /**
   * Number of detected quality issues.
   */
  readonly issueCount: number;

  /**
   * Percentage of the canonical feature vocabulary
   * represented by usable values.
   *
   * Normalized [0, 1].
   */
  readonly featureCoverage: number;

  /**
   * Number of canonical features that are unavailable.
   */
  readonly missingFeatureCount: number;

  /**
   * Number of canonical features that were invalid
   * before normalization/sanitization.
   */
  readonly invalidFeatureCount: number;

  /**
   * Whether any required observation-time source data
   * was considered stale.
   */
  readonly staleData: boolean;

  /**
   * Normalized timeframe coverage.
   *
   * 0 = no usable timeframe evidence.
   * 1 = complete expected timeframe evidence.
   */
  readonly timeframeCoverage: number;
}

/**
 * Feature-only observation.
 *
 * DO NOT add:
 *   forwardReturnPercentage
 *   maxFavorableExcursionPercentage
 *   maxAdverseExcursionPercentage
 *   outcomeClass
 *   or any other future-derived field.
 *
 * PatternObservation represents ONLY information available
 * at the exact observation timestamp.
 */
export interface PatternSemanticFingerprint {
  readonly trend: string;
  readonly momentum: string;
  readonly volatility: string;
  readonly volume: string;
  readonly structure: string;
  readonly regime: string;
  readonly key: string;
}

export interface PatternObservation {
  /**
   * Underlying 006A contract version.
   */
  readonly contractVersion: typeof PATTERN_FEATURE_CONTRACT_VERSION;

  /**
   * 006B snapshot/provenance metadata.
   */
  readonly metadata: PatternSnapshotMetadata;

  /**
   * Observation identity and source information.
   */
  readonly identity: PatternObservationIdentity;

  /**
   * Market price available at observation time.
   */
  readonly currentPrice: number | null;

  /**
   * Observation-time categorical market state derived from 005A�005K.
   */
  readonly marketState: PatternMarketState;

  /**
   * Categorical market-state representation.
   */
  readonly semanticFingerprint: PatternSemanticFingerprint;

  /**
   * Raw deterministic evidence from 005A–005K.
   */
  readonly technicalEvidence: PatternTechnicalEvidence;

  /**
   * Canonical normalized numerical feature vector.
   */
  readonly featureVector: PatternFeatureVector;

  /**
   * Observation-time data quality.
   */
  readonly quality: PatternObservationQuality;
}

/**
 * Future-derived label horizon.
 *
 * This belongs to outcome generation, not snapshot construction.
 */
export interface PatternOutcomeHorizon {
  readonly bars: number;
  readonly interval: MarketDataInterval;
}

/**
 * Future-derived outcome.
 *
 * This interface MUST remain separate from PatternObservation.
 *
 * These values are generated only after future market data
 * becomes available.
 */
export interface PatternOutcome {
  readonly horizon: PatternOutcomeHorizon;

  readonly forwardReturnPercentage: number | null;

  readonly maxFavorableExcursionPercentage: number | null;

  readonly maxAdverseExcursionPercentage: number | null;

  readonly outcomeClass: PatternOutcomeClass;
}

/**
 * Training-only composition.
 *
 * Observation exists first.
 * Outcome is generated later from future market data.
 *
 * This separation prevents look-ahead leakage.
 */
export interface LabeledPatternObservation {
  readonly observation: PatternObservation;
  readonly outcome: PatternOutcome;
}

