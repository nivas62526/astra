/**
 * ASTRA 006I-A -- Similarity Contract Factory
 *
 * Creates default similarity queries and validates them.
 * Does NOT perform any similarity computation.
 */

import {
  PatternObservation,
} from '../features/pattern-feature.types';

import {
  HistoricalSimilarityQuery,
  SimilarityQueryFilters,
  SIMILARITY_CONTRACT_VERSION,
  SIMILARITY_SCHEMA_VERSION,
  SIMILARITY_RESULT_VERSION,
  SIMILARITY_REQUIRED_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_SNAPSHOT_VERSION,
  SIMILARITY_REQUIRED_VECTOR_VERSION,
  SIMILARITY_REQUIRED_VOCABULARY_VERSION,
  SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION,
  SIMILARITY_EXPECTED_VECTOR_SIZE,
} from './similarity.types';

// ---------------------------------------------------------------------------
// Contract descriptor
// ---------------------------------------------------------------------------

/**
 * Immutable descriptor of the 006I contract and its upstream dependencies.
 * Useful for compatibility checks and documentation generation.
 */
export const SIMILARITY_CONTRACT = Object.freeze({
  version:               SIMILARITY_CONTRACT_VERSION,
  schemaVersion:         SIMILARITY_SCHEMA_VERSION,
  resultVersion:         SIMILARITY_RESULT_VERSION,
  requiredContracts: Object.freeze({
    contractVersion:        SIMILARITY_REQUIRED_CONTRACT_VERSION,
    snapshotVersion:        SIMILARITY_REQUIRED_SNAPSHOT_VERSION,
    vectorVersion:          SIMILARITY_REQUIRED_VECTOR_VERSION,
    vocabularyVersion:      SIMILARITY_REQUIRED_VOCABULARY_VERSION,
    memoryContractVersion:  SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION,
    memoryVectorVersion:    SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION,
  }),
  expectedVectorSize: SIMILARITY_EXPECTED_VECTOR_SIZE,
} as const);

// ---------------------------------------------------------------------------
// Default configuration
// ---------------------------------------------------------------------------

export const SIMILARITY_DEFAULTS = Object.freeze({
  candidateLimit:     50,
  finalLimit:         10,
  minimumSimilarity:  0.70,
} as const);

// ---------------------------------------------------------------------------
// Query factory
// ---------------------------------------------------------------------------

/**
 * Creates a fully populated HistoricalSimilarityQuery from a snapshot.
 *
 * The timeframe filter is automatically set to the snapshot's timeframe
 * to enforce same-timeframe similarity in v1.0.
 *
 * The excludeObservationId filter may be provided when the current
 * observation already exists in memory to prevent self-matching.
 */
export function createSimilarityQuery(
  snapshot: PatternObservation,
  options: {
    readonly candidateLimit?: number;
    readonly finalLimit?: number;
    readonly minimumSimilarity?: number;
    readonly requestId?: string;
    readonly requestedAt?: string;
    readonly excludeObservationId?: string;
    readonly filters?: Partial<SimilarityQueryFilters>;
  } = {},
): HistoricalSimilarityQuery {
  const {
    candidateLimit    = SIMILARITY_DEFAULTS.candidateLimit,
    finalLimit        = SIMILARITY_DEFAULTS.finalLimit,
    minimumSimilarity = SIMILARITY_DEFAULTS.minimumSimilarity,
    requestId         = crypto.randomUUID(),
    requestedAt       = new Date().toISOString(),
    excludeObservationId,
    filters           = {},
  } = options;

  return Object.freeze({
    snapshot,
    candidateLimit,
    finalLimit,
    minimumSimilarity,
    requestId,
    requestedAt,
    filters: Object.freeze({
      // Same-timeframe enforcement: always inherit from snapshot
      timeframe: snapshot.identity.timeframe,
      requireValidQuality: true,
      requireCompleteFeatureVector: false,
      ...filters,
      // excludeObservationId always applied last and is not overridable by filters
      ...(excludeObservationId ? { excludeObservationId } : {}),
    }),
  });
}

// ---------------------------------------------------------------------------
// Query validation
// ---------------------------------------------------------------------------

export interface SimilarityQueryValidation {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

/**
 * Validates a HistoricalSimilarityQuery.
 *
 * Does NOT call validatePatternObservation (that is done in the schema stage).
 * Validates structural and range constraints only.
 */
export function validateSimilarityQuery(
  query: HistoricalSimilarityQuery,
): SimilarityQueryValidation {
  const violations: string[] = [];

  // requestId
  if (!query.requestId || query.requestId.trim() === '') {
    violations.push('requestId must be a non-empty string');
  }

  // requestedAt
  if (!query.requestedAt || Number.isNaN(new Date(query.requestedAt).getTime())) {
    violations.push('requestedAt must be a valid ISO-8601 timestamp');
  }

  // candidateLimit
  if (
    !Number.isInteger(query.candidateLimit) ||
    query.candidateLimit < 1 ||
    query.candidateLimit > 500
  ) {
    violations.push('candidateLimit must be an integer in [1, 500]');
  }

  // finalLimit
  if (
    !Number.isInteger(query.finalLimit) ||
    query.finalLimit < 1 ||
    query.finalLimit > 100
  ) {
    violations.push('finalLimit must be an integer in [1, 100]');
  }

  if (
    Number.isInteger(query.candidateLimit) &&
    Number.isInteger(query.finalLimit) &&
    query.finalLimit > query.candidateLimit
  ) {
    violations.push('finalLimit must be <= candidateLimit');
  }

  // minimumSimilarity
  if (
    typeof query.minimumSimilarity !== 'number' ||
    !Number.isFinite(query.minimumSimilarity) ||
    query.minimumSimilarity < 0 ||
    query.minimumSimilarity > 1
  ) {
    violations.push('minimumSimilarity must be a finite number in [0, 1]');
  }

  // snapshot present
  if (!query.snapshot) {
    violations.push('snapshot must be provided');
  }

  // snapshot metadata versions
  if (query.snapshot?.metadata) {
    const meta = query.snapshot.metadata;

    if (meta.contractVersion !== SIMILARITY_REQUIRED_CONTRACT_VERSION) {
      violations.push(
        `snapshot.metadata.contractVersion must be '${SIMILARITY_REQUIRED_CONTRACT_VERSION}', ` +
        `received '${meta.contractVersion}'`,
      );
    }

    if (meta.snapshotVersion !== SIMILARITY_REQUIRED_SNAPSHOT_VERSION) {
      violations.push(
        `snapshot.metadata.snapshotVersion must be '${SIMILARITY_REQUIRED_SNAPSHOT_VERSION}', ` +
        `received '${meta.snapshotVersion}'`,
      );
    }

    if (meta.vectorVersion !== SIMILARITY_REQUIRED_VECTOR_VERSION) {
      violations.push(
        `snapshot.metadata.vectorVersion must be '${SIMILARITY_REQUIRED_VECTOR_VERSION}', ` +
        `received '${meta.vectorVersion}'`,
      );
    }

    if (meta.featureVocabularyVersion !== SIMILARITY_REQUIRED_VOCABULARY_VERSION) {
      violations.push(
        `snapshot.metadata.featureVocabularyVersion must be '${SIMILARITY_REQUIRED_VOCABULARY_VERSION}', ` +
        `received '${meta.featureVocabularyVersion}'`,
      );
    }
  }

  // feature vector size
  if (query.snapshot?.featureVector) {
    const fv = query.snapshot.featureVector;

    if (fv.values.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `snapshot.featureVector.values must have exactly ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements, ` +
        `received ${fv.values.length}`,
      );
    }

    if (fv.names.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `snapshot.featureVector.names must have exactly ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements, ` +
        `received ${fv.names.length}`,
      );
    }

    if (!Array.isArray(fv.availability) || fv.availability.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `snapshot.featureVector.availability must be an array of exactly ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements`,
      );
    }

    // Any NaN or Infinity in values is caught here before scoring
    if (fv.values.some((v) => !Number.isFinite(v))) {
      violations.push(
        'snapshot.featureVector.values must contain only finite numbers (no NaN, no Infinity)',
      );
    }
  }

  return Object.freeze({
    valid: violations.length === 0,
    violations: Object.freeze([...violations]),
  });
}
