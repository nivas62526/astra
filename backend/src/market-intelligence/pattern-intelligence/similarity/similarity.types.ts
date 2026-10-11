/**
 * ASTRA 006I — Historical Pattern Similarity Engine
 *
 * Similarity Contract v1.0
 *
 * 006I answers one question:
 *   "Has ASTRA seen a market situation similar to the current one before,
 *    and what happened in those historical situations?"
 *
 * 006I MUST NOT:
 *   - Train models
 *   - Produce BUY/SELL decisions
 *   - Replace 006E Decision Intelligence
 *   - Treat similarity as probability
 *   - Treat historical outcome as guaranteed future behavior
 *   - Modify 006A-006H contracts
 *   - Create a second Qdrant client
 *   - Use future market data in query construction
 *   - Invent historical outcomes
 *
 * Similarity is EVIDENCE, not prediction.
 *
 * Compatible upstream contracts:
 *   006A-1.0                 Pattern Feature Contract
 *   006A-VECTOR-1            Feature vector version
 *   006B-SNAPSHOT-1          Pattern Snapshot version
 *   006B-FEATURE-REGISTRY-1  Feature vocabulary
 *   006C-1.0                 Historical Pattern Memory
 *   006C-VECTOR-1            Memory vector version
 */

import {
  PatternObservation,
} from '../features/pattern-feature.types';

import {
  EvidenceDirection,
} from '../decision/decision-model.types';

// ---------------------------------------------------------------------------
// Contract versions
// ---------------------------------------------------------------------------

export const SIMILARITY_CONTRACT_VERSION = '006I-1.0';
export const SIMILARITY_SCHEMA_VERSION   = '006I-SCHEMA-1';
export const SIMILARITY_RESULT_VERSION   = '006I-RESULT-1';

// ---------------------------------------------------------------------------
// Upstream compatibility references (frozen)
// ---------------------------------------------------------------------------

export const SIMILARITY_REQUIRED_CONTRACT_VERSION        = '006A-1.0';
export const SIMILARITY_REQUIRED_SNAPSHOT_VERSION        = '006B-SNAPSHOT-1';
export const SIMILARITY_REQUIRED_VECTOR_VERSION          = '006A-VECTOR-1';
export const SIMILARITY_REQUIRED_VOCABULARY_VERSION      = '006B-FEATURE-REGISTRY-1';
export const SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION = '006C-1.0';
export const SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION   = '006C-VECTOR-1';

/** Canonical 55-feature vector size required for all similarity operations. */
export const SIMILARITY_EXPECTED_VECTOR_SIZE = 55;

// ---------------------------------------------------------------------------
// Failure codes
// ---------------------------------------------------------------------------

export const SIMILARITY_FAILURE_CODES = [
  'SIMILARITY_UNAVAILABLE',
  'NO_COMPATIBLE_HISTORY',
  'VECTOR_SCHEMA_INVALID',
  'QUERY_VECTOR_INVALID',
  'QDRANT_UNAVAILABLE',
  'QDRANT_SEARCH_FAILED',
  'HISTORICAL_RECORD_INVALID',
  'OUTCOME_DATA_INVALID',
  'VERSION_INCOMPATIBLE',
  'CURRENT_SNAPSHOT_INVALID',
  'SAFETY_GATE_FAILED',
  'LEAKAGE_DETECTED',
] as const;

export type SimilarityFailureCode =
  (typeof SIMILARITY_FAILURE_CODES)[number];

// ---------------------------------------------------------------------------
// Result status
// ---------------------------------------------------------------------------

export const SIMILARITY_STATUSES = [
  'SUCCESS',
  'PARTIAL',      // matches found but below minimum confidence
  'UNAVAILABLE',  // infrastructure failure -- NOT the same as no history
  'NO_HISTORY',   // healthy system, zero compatible records found
  'REJECTED',     // query snapshot itself is invalid
] as const;

export type SimilarityStatus = (typeof SIMILARITY_STATUSES)[number];

// ---------------------------------------------------------------------------
// Evidence quality levels
// ---------------------------------------------------------------------------

export const SIMILARITY_EVIDENCE_QUALITY_LEVELS = [
  'STRONG',        // >=10 matches and topSimilarity >= 0.85
  'MODERATE',      // >=5 matches and topSimilarity >= 0.75
  'WEAK',          // >=1 match above minimumSimilarity
  'INSUFFICIENT',  // 0 matches after filtering
  'UNAVAILABLE',   // system failure prevented search
] as const;

export type SimilarityEvidenceQuality =
  (typeof SIMILARITY_EVIDENCE_QUALITY_LEVELS)[number];

// ---------------------------------------------------------------------------
// Historical outcome classes
// ---------------------------------------------------------------------------

export const HISTORICAL_OUTCOME_CLASSES = [
  'POSITIVE',
  'NEGATIVE',
  'NEUTRAL',
  'UNRESOLVED',
  'UNKNOWN',
] as const;

export type HistoricalOutcomeClass =
  (typeof HISTORICAL_OUTCOME_CLASSES)[number];

// ---------------------------------------------------------------------------
// Query filters
// ---------------------------------------------------------------------------

/**
 * Optional filters applied before and during candidate retrieval.
 *
 * When a filter is omitted, the engine applies no restriction for
 * that dimension.
 *
 * filters.timeframe defaults to the query snapshot's timeframe
 * (same-timeframe enforcement in v1.0).
 */
export interface SimilarityQueryFilters {
  readonly symbol?: string;
  readonly exchange?: string;
  readonly assetType?: string;
  readonly currency?: string;

  /**
   * Defaults to the current snapshot's timeframe.
   * Cross-timeframe similarity is NOT supported in v1.0.
   */
  readonly timeframe?: string;

  readonly source?: string;
  readonly observedFrom?: string;  // ISO-8601
  readonly observedTo?: string;    // ISO-8601
  readonly semanticFingerprintKey?: string;

  /** Only match records whose quality.valid === true. Default: true. */
  readonly requireValidQuality?: boolean;

  /** Only match records with featureCoverage === 1. Default: false. */
  readonly requireCompleteFeatureVector?: boolean;

  /**
   * Exclude this observationId from results.
   * Set to current observation's ID when it already exists in memory
   * to prevent self-matching at 100% similarity.
   */
  readonly excludeObservationId?: string;
}

// ---------------------------------------------------------------------------
// Similarity query
// ---------------------------------------------------------------------------

export interface HistoricalSimilarityQuery {
  /** The current market snapshot to search from. */
  readonly snapshot: PatternObservation;

  /**
   * Number of candidates to retrieve from Qdrant (ANN phase).
   * Default: 50.
   */
  readonly candidateLimit: number;

  /**
   * Number of top matches to return after exact scoring and ranking.
   * Must be <= candidateLimit.
   * Default: 10.
   */
  readonly finalLimit: number;

  /**
   * Minimum finalSimilarity score required to include a match.
   * Matches below this threshold are excluded.
   * Default: 0.70.
   */
  readonly minimumSimilarity: number;

  readonly filters: SimilarityQueryFilters;

  readonly requestId: string;
  readonly requestedAt: string;  // ISO-8601
}

// ---------------------------------------------------------------------------
// Score breakdown -- independently observable for every match
// ---------------------------------------------------------------------------

/**
 * All similarity dimensions are preserved individually.
 * The finalSimilarity is a weighted composite, never an opaque number.
 *
 * Weights:
 *   vector:       0.45
 *   feature:      0.25
 *   semantic:     0.20
 *   quality:      0.05
 *   availability: 0.05
 */
export interface SimilarityScoreBreakdown {
  /** Cosine similarity between query and historical feature vectors. [0, 1] */
  readonly vectorSimilarity: number;

  /** Mean per-feature agreement weighted by availability state. [0, 1] */
  readonly featureSimilarity: number;

  /** Weighted semantic fingerprint dimension match. [0, 1] */
  readonly semanticSimilarity: number;

  /** Historical observation quality.score. [0, 1] */
  readonly qualityAdjustment: number;

  /** Proportion of AVAILABLE features in the historical record. [0, 1] */
  readonly availabilityPenalty: number;

  /** Weighted composite. Clamped to [0, 1]. */
  readonly finalSimilarity: number;
}

// ---------------------------------------------------------------------------
// Individual match
// ---------------------------------------------------------------------------

export interface HistoricalSimilarityMatch {
  readonly observationId: string;
  readonly observationKey: string;
  readonly identityHash: string;

  /** 1-indexed rank in the final result set. */
  readonly rank: number;

  readonly score: SimilarityScoreBreakdown;

  /** The complete original 006B observation. */
  readonly observation: PatternObservation;

  /** When the record was stored in 006C memory (ISO-8601). */
  readonly storedAt: string;

  /** ISO-8601 market timestamp of the historical observation. */
  readonly observedAt: string;
}

// ---------------------------------------------------------------------------
// Historical outcome distribution
// ---------------------------------------------------------------------------

/**
 * Aggregate historical behavior across matched observations.
 *
 * In 006I v1.0, return statistics are always null because 006C stores
 * only observation-time data, not future-derived outcomes.
 *
 * The directional distribution is derived from the historical
 * marketState.trend -- NOT a future return label.
 *
 * Display as "historical trend state distribution".
 * NEVER display as "probability of going up".
 */
export interface HistoricalOutcomeDistribution {
  readonly sampleSize: number;

  readonly positiveCount: number;    // trend === 'BULLISH'
  readonly negativeCount: number;    // trend === 'BEARISH'
  readonly neutralCount: number;     // trend === 'NEUTRAL'
  readonly unresolvedCount: number;  // reserved; always 0 in v1.0
  readonly unknownCount: number;     // reserved; always 0 in v1.0

  /** Proportion of matches with BULLISH trend. [0, 1] */
  readonly positiveRate: number;

  /** Proportion of matches with BEARISH trend. [0, 1] */
  readonly negativeRate: number;

  /** Proportion of matches with NEUTRAL trend. [0, 1] */
  readonly neutralRate: number;

  /**
   * Future-outcome statistics.
   * All null in 006I v1.0.
   * Reserved for 006J+ when an outcome database is available.
   */
  readonly meanReturn: number | null;
  readonly medianReturn: number | null;
  readonly meanMfe: number | null;
  readonly medianMfe: number | null;
  readonly meanMae: number | null;
  readonly medianMae: number | null;
  readonly bestReturn: number | null;
  readonly worstReturn: number | null;
}

// ---------------------------------------------------------------------------
// Evidence provenance
// ---------------------------------------------------------------------------

export interface SimilarityProvenance {
  readonly source: 'HISTORICAL_PATTERN_MEMORY';
  readonly memoryContractVersion: typeof SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION;
  readonly similarityContractVersion: typeof SIMILARITY_CONTRACT_VERSION;
  readonly vectorVersion: typeof SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION;
  readonly requestId: string;
  readonly queriedAt: string;
  readonly candidatesRetrieved: number;
  readonly candidatesCompatible: number;
  readonly matchesFound: number;
  readonly matchedObservationIds: readonly string[];
  readonly searchLatencyMs: number;
  readonly rankingLatencyMs: number;
  readonly totalLatencyMs: number;
}

// ---------------------------------------------------------------------------
// Historical similarity evidence -- 006E compatible
// ---------------------------------------------------------------------------

/**
 * The structured output of 006I that feeds 006E Decision Intelligence.
 *
 * Conforms to EvidenceSignal (006E) for direct consumption.
 * Extended with 006I-specific fields.
 *
 * 006I supplies evidence. 006E decides what weight it deserves.
 * 006I MUST NOT modify DecisionState directly.
 */
export interface HistoricalSimilarityEvidence {
  // -- EvidenceSignal fields (006E interface) --------------------------------

  readonly id: string;
  readonly source: 'ASTRA_006I_HISTORICAL_SIMILARITY';
  readonly category: 'HISTORICAL';
  readonly direction: EvidenceDirection;

  /** [0, 1] -- decays with low sample size. */
  readonly strength: number;

  /** [0, 1] -- requires both quality and quantity of matches. */
  readonly confidence: number;

  /** [0, 1] -- reflects evidenceQuality classification. */
  readonly reliability: number;

  /** [0, 1] -- mean quality.score of matched historical records. */
  readonly dataQuality: number;

  readonly timestamp: string;
  readonly timeframe: string;

  /** JSON-serialized SimilarityProvenance. */
  readonly provenance: string;

  // -- 006I-specific extensions ---------------------------------------------

  readonly matches: readonly HistoricalSimilarityMatch[];
  readonly outcomeDistribution: HistoricalOutcomeDistribution;
  readonly evidenceQuality: SimilarityEvidenceQuality;
  readonly matchCount: number;
  readonly topSimilarity: number;
  readonly meanSimilarity: number;
}

// ---------------------------------------------------------------------------
// Failure record
// ---------------------------------------------------------------------------

export interface SimilarityFailure {
  readonly code: SimilarityFailureCode;
  readonly message: string;
  readonly stage: string;
  readonly recoverable: boolean;
}

// ---------------------------------------------------------------------------
// Latency breakdown
// ---------------------------------------------------------------------------

export interface SimilarityLatency {
  readonly queryPreparationMs: number;
  readonly compatibilityMs: number;
  readonly qdrantSearchMs: number;
  readonly rankingMs: number;
  readonly outcomeAggregationMs: number;
  readonly evidenceBuildMs: number;
  readonly totalMs: number;
}

// ---------------------------------------------------------------------------
// Final result -- complete output of 006I
// ---------------------------------------------------------------------------

export interface HistoricalSimilarityResult {
  readonly success: boolean;
  readonly status: SimilarityStatus;

  /** UUID identifying this specific similarity run. */
  readonly similarityId: string;

  readonly requestId: string;

  /**
   * Populated on SUCCESS or PARTIAL.
   * Null on UNAVAILABLE, NO_HISTORY, or REJECTED.
   *
   * UNAVAILABLE != NO_HISTORY != NEUTRAL.
   * Infrastructure failure must NEVER become market direction.
   */
  readonly evidence: HistoricalSimilarityEvidence | null;

  readonly failures: readonly SimilarityFailure[];
  readonly latency: SimilarityLatency;
  readonly timestamp: string;
}
