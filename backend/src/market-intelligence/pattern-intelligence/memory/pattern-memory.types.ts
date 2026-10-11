import {
  PatternObservation,
  PatternObservationIdentity,
} from '../features/pattern-feature.types';

export const PATTERN_MEMORY_CONTRACT_VERSION = '006C-1.0';
export const PATTERN_MEMORY_SCHEMA_VERSION = '006C-SCHEMA-1';
export const PATTERN_MEMORY_VECTOR_VERSION = '006C-VECTOR-1';

export const PATTERN_MEMORY_VECTOR_SIZE = 55;

/**
 * The Qdrant collection is an index only. PostgreSQL owns the immutable
 * observation record and the vector-index lifecycle.
 */
export const PATTERN_MEMORY_QDRANT_COLLECTION =
  'astra_pattern_memory';

export const PATTERN_MEMORY_IDENTITY_VERSION =
  '006C-IDENTITY-1';

export type PatternMemoryIndexStatus =
  | 'NOT_ELIGIBLE'
  | 'PENDING'
  | 'INDEXED'
  | 'FAILED';

export interface PatternMemoryVectorIndex {
  readonly status: PatternMemoryIndexStatus;
  readonly pointId: string | null;
  readonly collectionName: string;
  readonly lastIndexedAt: string | null;
  readonly lastError: string | null;
}

export interface PatternMemoryIdentity {
  readonly canonical: {
    readonly symbol: string;
    readonly exchange: string;
    readonly assetType: string;
    readonly currency: string;
    readonly timeframe: string;
    readonly timestamp: string;
    readonly source: string;
    readonly contractVersion: string;
    readonly snapshotVersion: string;
    readonly vectorVersion: string;
    readonly featureVocabularyVersion: string;
    readonly memoryContractVersion: string;
    readonly memorySchemaVersion: string;
    readonly memoryVectorVersion: string;
  };
  readonly canonicalJson: string;
  readonly identityHash: string;
  readonly observationId: string;
  readonly observationKey: string;
  readonly qdrantPointId: string;
}

export interface HistoricalPatternMemoryRecord {
  readonly observationId: string;
  readonly observationKey: string;

  /**
   * The complete immutable 006B observation.
   *
   * 006C stores the observation; it does not add outcomes,
   * labels, predictions, or trading decisions.
   */
  readonly observation: PatternObservation;

  /**
   * Explicitly preserved identity for efficient canonical filtering.
   */
  readonly identity: PatternObservationIdentity;

  /**
   * SHA-256 digest of the canonical observation identity/version tuple.
   * Used for deterministic idempotency.
   */
  readonly identityHash: string;

  /**
   * Persistence timestamp, distinct from the market observation timestamp.
   */
  readonly storedAt: string;

  /**
   * Qdrant indexing state. PostgreSQL remains the source of truth.
   */
  readonly vectorIndex: PatternMemoryVectorIndex;
}

export interface PatternMemoryStoreResult {
  readonly record: HistoricalPatternMemoryRecord;
  readonly created: boolean;
  readonly vectorIndex: PatternMemoryVectorIndex;
}

export interface PatternMemoryQuery {
  readonly symbol?: string;
  readonly exchange?: string;
  readonly assetType?: string;
  readonly currency?: string;
  readonly timeframe?: string;
  readonly source?: string;

  readonly observedFrom?: string;
  readonly observedTo?: string;

  readonly semanticFingerprintKey?: string;

  readonly requireValidQuality?: boolean;
  readonly requireCompleteFeatureVector?: boolean;

  readonly limit?: number;
  readonly offset?: number;
}

export interface PatternMemoryCompatibility {
  readonly contractVersion: string;
  readonly snapshotVersion: string;
  readonly vectorVersion: string;
  readonly featureVocabularyVersion: string;
}

export interface PatternMemoryIndexRecoveryResult {
  readonly examined: number;
  readonly indexed: number;
  readonly failed: number;
  readonly skipped: number;
}
