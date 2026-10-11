/**
 * ASTRA 006I-C -- Similarity Query Builder
 *
 * Extracts the query vector and metadata from a PatternObservation
 * and packages it into a validated HistoricalSimilarityQuery.
 *
 * Also performs the first leakage check:
 *   - snapshot timestamp must not be in the future
 *   - feature values must not contain NaN or Infinity
 */

import { Injectable } from '@nestjs/common';

import {
  PatternObservation,
} from '../../features/pattern-feature.types';

import {
  HistoricalSimilarityQuery,
  SimilarityQueryFilters,
  SimilarityFailureCode,
} from '../similarity.types';

import {
  createSimilarityQuery,
  SIMILARITY_DEFAULTS,
} from '../similarity-contract';

// ---------------------------------------------------------------------------
// Builder result
// ---------------------------------------------------------------------------

export type QueryBuildSuccess = {
  readonly ok: true;
  readonly query: HistoricalSimilarityQuery;
};

export type QueryBuildFailure = {
  readonly ok: false;
  readonly code: SimilarityFailureCode;
  readonly message: string;
};

export type QueryBuildResult = QueryBuildSuccess | QueryBuildFailure;

// ---------------------------------------------------------------------------
// Builder options
// ---------------------------------------------------------------------------

export interface SimilarityQueryBuildOptions {
  readonly candidateLimit?: number;
  readonly finalLimit?: number;
  readonly minimumSimilarity?: number;
  readonly requestId?: string;
  readonly requestedAt?: string;
  readonly excludeObservationId?: string;
  readonly filters?: Partial<SimilarityQueryFilters>;
}

// ---------------------------------------------------------------------------
// Query builder service
// ---------------------------------------------------------------------------

@Injectable()
export class SimilarityQueryBuilder {

  /**
   * Builds a HistoricalSimilarityQuery from a PatternObservation.
   *
   * Validates leakage conditions and query vector integrity before
   * returning. A failure result must be treated as QUERY_VECTOR_INVALID
   * or LEAKAGE_DETECTED by the orchestrator.
   */
  build(
    snapshot: PatternObservation,
    options: SimilarityQueryBuildOptions = {},
  ): QueryBuildResult {
    const requestedAt = options.requestedAt ?? new Date().toISOString();

    // 1. Leakage check: query timestamp must not be in the future
    const leakageError = this.checkLeakage(snapshot, requestedAt);
    if (leakageError) {
      return { ok: false, code: 'LEAKAGE_DETECTED', message: leakageError };
    }

    // 2. Feature vector integrity check
    const vectorError = this.checkQueryVector(snapshot);
    if (vectorError) {
      return { ok: false, code: 'QUERY_VECTOR_INVALID', message: vectorError };
    }

    // 3. Build the query (timeframe filter automatically inherited)
    const query = createSimilarityQuery(snapshot, {
      ...options,
      requestedAt,
    });

    return { ok: true, query };
  }

  /**
   * Extracts the raw float array for Qdrant search.
   * Input must already be validated (via build()).
   */
  extractQueryVector(snapshot: PatternObservation): readonly number[] {
    return snapshot.featureVector.values;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private checkLeakage(
    snapshot: PatternObservation,
    requestedAt: string,
  ): string | null {
    const snapshotTs = snapshot.identity.timestamp;

    if (!snapshotTs) {
      return 'Snapshot identity.timestamp is missing';
    }

    const snapshotDate = new Date(snapshotTs);
    if (Number.isNaN(snapshotDate.getTime())) {
      return `Snapshot identity.timestamp is not a valid ISO-8601 date: '${snapshotTs}'`;
    }

    const requestDate = new Date(requestedAt);
    if (Number.isNaN(requestDate.getTime())) {
      return `requestedAt is not a valid ISO-8601 date: '${requestedAt}'`;
    }

    // A snapshot with a future timestamp would contain look-ahead data
    if (snapshotDate > requestDate) {
      return (
        `Look-ahead leakage detected: snapshot timestamp '${snapshotTs}' ` +
        `is after requestedAt '${requestedAt}'`
      );
    }

    return null;
  }

  private checkQueryVector(snapshot: PatternObservation): string | null {
    const fv = snapshot.featureVector;

    if (!fv || !Array.isArray(fv.values)) {
      return 'featureVector or featureVector.values is missing';
    }

    const badIndices = fv.values
      .map((v, i) => ({ v, i }))
      .filter(({ v }) => !Number.isFinite(v));

    if (badIndices.length > 0) {
      const preview = badIndices
        .slice(0, 3)
        .map(({ i, v }) => `[${i}]=${v}`)
        .join(', ');
      return (
        `Query feature vector contains ${badIndices.length} non-finite value(s): ${preview}`
      );
    }

    return null;
  }
}
