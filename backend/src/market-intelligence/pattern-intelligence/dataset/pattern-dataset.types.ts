import { MarketCandle, MarketDataInterval } from '../../domain/market.types';
import {
  PatternMemoryCompatibility,
} from '../memory/pattern-memory.types';

export const PATTERN_DATASET_CONTRACT_VERSION = '006D-1.0';
export const PATTERN_DATASET_SCHEMA_VERSION = '006D-SCHEMA-1';

export type PatternDatasetLabelKind =
  | 'CONTINUOUS_RETURN'
  | 'THREE_CLASS'
  | 'FIVE_CLASS';

export type PatternDatasetSplitName =
  | 'TRAIN'
  | 'VALIDATION'
  | 'TEST';

export type PatternDatasetExclusionReason =
  | 'DUPLICATE_OBSERVATION'
  | 'INCOMPATIBLE_VERSION'
  | 'INVALID_OBSERVATION'
  | 'QUALITY_INVALID'
  | 'FEATURE_COVERAGE_TOO_LOW'
  | 'INVALID_FEATURES'
  | 'STALE_OBSERVATION'
  | 'MISSING_OUTCOME_SERIES'
  | 'INVALID_OUTCOME_SERIES'
  | 'INSUFFICIENT_FUTURE_CANDLES'
  | 'NON_CONTIGUOUS_FUTURE_CANDLES';

export interface PatternDatasetLabelDefinition {
  readonly kind: PatternDatasetLabelKind;
  /** Percentage move treated as neutral for categorical labels. */
  readonly neutralBandPercentage?: number;
  /** Percentage move treated as strong for five-class labels. */
  readonly strongBandPercentage?: number;
}

export interface PatternDatasetQualityFilter {
  readonly requireValidQuality: boolean;
  readonly minimumFeatureCoverage: number;
  readonly rejectInvalidFeatures: boolean;
  readonly rejectStaleData: boolean;
}

export interface PatternDatasetTimeSplit {
  readonly trainRatio: number;
  readonly validationRatio: number;
  readonly testRatio: number;
}

export interface PatternDatasetConfig {
  readonly compatibility: PatternMemoryCompatibility;
  readonly horizons: readonly number[];
  readonly label: PatternDatasetLabelDefinition;
  readonly quality: PatternDatasetQualityFilter;
  readonly split: PatternDatasetTimeSplit;
}

/**
 * Outcome candles carry their market identity explicitly so records can never
 * be labelled with another instrument/provider/timeframe's future prices.
 */
export interface PatternDatasetCandle extends MarketCandle {
  readonly symbol: string;
  readonly exchange: string;
  readonly assetType: string;
  readonly currency: string;
  readonly timeframe: MarketDataInterval;
  readonly source: string;
}

export interface PatternDatasetTarget {
  readonly horizonBars: number;
  readonly interval: MarketDataInterval;
  readonly forwardReturnPercentage: number;
  readonly maxFavorableExcursionPercentage: number;
  readonly maxAdverseExcursionPercentage: number;
  readonly label: number | string;
  readonly outcomeObservedAt: string;
}

export interface PatternDatasetSample {
  readonly observationId: string;
  readonly observationKey: string;
  readonly observedAt: string;
  readonly symbol: string;
  readonly exchange: string;
  readonly assetType: string;
  readonly currency: string;
  readonly timeframe: MarketDataInterval;
  readonly source: string;
  /** Frozen 006B feature data only. No future price data belongs here. */
  readonly featureNames: readonly string[];
  readonly featureValues: readonly number[];
  readonly featureAvailability: readonly string[];
  readonly targets: readonly PatternDatasetTarget[];
}

export interface PatternDatasetExclusion {
  readonly observationId: string;
  readonly reason: PatternDatasetExclusionReason;
  readonly detail: string;
}

export interface PatternDatasetSplit {
  readonly name: PatternDatasetSplitName;
  readonly samples: readonly PatternDatasetSample[];
  readonly observedFrom: string | null;
  readonly observedTo: string | null;
}

export interface PatternDatasetMetadata {
  readonly datasetId: string;
  readonly fingerprint: string;
  readonly contractVersion: string;
  readonly schemaVersion: string;
  readonly compatibility: PatternMemoryCompatibility;
  readonly label: PatternDatasetLabelDefinition;
  readonly horizons: readonly number[];
  readonly quality: PatternDatasetQualityFilter;
  readonly split: PatternDatasetTimeSplit;
  readonly createdAt: string;
  readonly sourceRecordCount: number;
  readonly sampleCount: number;
  readonly excludedCount: number;
}

export interface PatternDataset {
  readonly metadata: PatternDatasetMetadata;
  readonly train: PatternDatasetSplit;
  readonly validation: PatternDatasetSplit;
  readonly test: PatternDatasetSplit;
  readonly exclusions: readonly PatternDatasetExclusion[];
}
