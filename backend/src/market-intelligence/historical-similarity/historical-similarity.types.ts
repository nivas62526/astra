import type { KnowledgeContextResult } from '../knowledge-context/knowledge-context.types';
import type { PatternObservation } from '../pattern-intelligence/features/pattern-feature.types';
import type {
  HistoricalOutcomeDistribution,
  HistoricalSimilarityResult,
} from '../pattern-intelligence/similarity/similarity.types';

export type HistoricalSimilarityAvailability =
  'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';

export interface HistoricalSimilarityInput {
  /**
   * A 006B observation built at the current decision time. KCE context is
   * linked to this snapshot, not converted into invented feature values.
   */
  readonly snapshot?: PatternObservation;
  readonly candidateLimit?: number;
  readonly finalLimit?: number;
  readonly minimumSimilarity?: number;
}

export interface HistoricalFeatureComparison {
  readonly feature: string;
  readonly currentValue: number | null;
  readonly historicalValue: number | null;
  readonly relation: 'SIMILAR' | 'DIFFERENT' | 'MISSING';
}

export interface HistoricalSituationMatch {
  readonly rank: number;
  readonly observationId: string;
  readonly observedAt: string;
  readonly sourceRecordId: string;
  readonly similarity: number;
  readonly featureComparisons: readonly HistoricalFeatureComparison[];
  /** 006I does not provide future outcomes. This remains null unless recorded. */
  readonly recordedOutcome: HistoricalOutcomeDistribution | null;
  readonly limitation: string | null;
}

export interface HistoricalCandidateExclusion {
  readonly candidateId: string | null;
  readonly reason: string;
  readonly code: string;
}

export interface HistoricalSimilarityIntelligenceResult {
  readonly version: 'HISTORICAL-SIMILARITY-INTELLIGENCE-1.0';
  readonly analyzedAt: string;
  readonly availability: HistoricalSimilarityAvailability;
  readonly sourceResult: Pick<
    HistoricalSimilarityResult,
    'status' | 'success' | 'similarityId'
  > & {
    /** Preserves 006I's JSON-serialized provenance without inventing a new format. */
    readonly provenance: string | null;
  };
  readonly matches: readonly HistoricalSituationMatch[];
  readonly excludedCandidates: readonly HistoricalCandidateExclusion[];
  readonly warnings: readonly string[];
}

export interface HistoricalSimilarityContextRequest {
  readonly context: KnowledgeContextResult;
  readonly input?: HistoricalSimilarityInput;
  readonly requestId: string;
}
