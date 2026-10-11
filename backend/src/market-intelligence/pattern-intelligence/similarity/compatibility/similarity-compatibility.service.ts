/**
 * ASTRA 006I-D -- Similarity Compatibility Gate
 *
 * Checks whether a historical record is compatible with the current
 * similarity query before expensive exact scoring occurs.
 *
 * Compatibility is based on schema versions and identity filters.
 * An incompatible record is silently excluded -- it is NOT an error.
 * The count of excluded records is tracked in provenance.
 */

import { Injectable } from '@nestjs/common';

import {
  SIMILARITY_REQUIRED_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_SNAPSHOT_VERSION,
  SIMILARITY_REQUIRED_VECTOR_VERSION,
  SIMILARITY_REQUIRED_VOCABULARY_VERSION,
  SIMILARITY_EXPECTED_VECTOR_SIZE,
  HistoricalSimilarityQuery,
} from '../similarity.types';

// ---------------------------------------------------------------------------
// Qdrant payload shape (as stored by 006C)
// ---------------------------------------------------------------------------

/**
 * Flat Qdrant payload fields written by 006C.
 * Must stay in sync with HistoricalPatternMemoryService.toQdrantPayload().
 */
export interface QdrantMemoryPayload {
  readonly observationId: string;
  readonly identityHash: string;
  readonly symbol: string;
  readonly exchange: string;
  readonly assetType: string;
  readonly currency: string;
  readonly timeframe: string;
  readonly observedAt: string;
  readonly source: string;
  readonly semanticFingerprintKey: string;
  readonly qualityScore: number;
  readonly qualityValid: boolean;
  readonly contractVersion: string;
  readonly snapshotVersion: string;
  readonly vectorVersion: string;
  readonly featureVocabularyVersion: string;
}

// ---------------------------------------------------------------------------
// Qdrant search result (typed wrapper)
// ---------------------------------------------------------------------------

export interface QdrantSearchResult {
  readonly id: string;
  readonly score: number;
  readonly payload: QdrantMemoryPayload;
}

// ---------------------------------------------------------------------------
// Compatibility service
// ---------------------------------------------------------------------------

@Injectable()
export class SimilarityCompatibilityService {

  /**
   * Returns true only when a Qdrant search result is schema-compatible
   * with the current query and passes all active filters.
   */
  isCompatible(
    result: QdrantSearchResult,
    query: HistoricalSimilarityQuery,
  ): boolean {
    const p = result.payload;

    // Version compatibility (exact match required -- no approximate adaptation)
    if (p.contractVersion !== SIMILARITY_REQUIRED_CONTRACT_VERSION) return false;
    if (p.snapshotVersion !== SIMILARITY_REQUIRED_SNAPSHOT_VERSION) return false;
    if (p.vectorVersion   !== SIMILARITY_REQUIRED_VECTOR_VERSION)   return false;
    if (p.featureVocabularyVersion !== SIMILARITY_REQUIRED_VOCABULARY_VERSION) return false;

    // Same-timeframe enforcement (v1.0)
    const requiredTimeframe = query.filters.timeframe ?? query.snapshot.identity.timeframe;
    if (p.timeframe !== requiredTimeframe) return false;

    // Exclude current observation (self-match prevention)
    if (
      query.filters.excludeObservationId &&
      p.observationId === query.filters.excludeObservationId
    ) {
      return false;
    }

    // Quality filter
    if (query.filters.requireValidQuality !== false && !p.qualityValid) {
      return false;
    }

    // Optional identity filters
    if (query.filters.symbol && p.symbol !== query.filters.symbol.trim().toUpperCase()) {
      return false;
    }
    if (query.filters.exchange && p.exchange !== query.filters.exchange.trim().toUpperCase()) {
      return false;
    }
    if (query.filters.assetType && p.assetType !== query.filters.assetType.trim().toUpperCase()) {
      return false;
    }
    if (query.filters.currency && p.currency !== query.filters.currency.trim().toUpperCase()) {
      return false;
    }
    if (query.filters.source && p.source !== query.filters.source.trim().toLowerCase()) {
      return false;
    }

    // Semantic fingerprint
    if (
      query.filters.semanticFingerprintKey &&
      p.semanticFingerprintKey !== query.filters.semanticFingerprintKey
    ) {
      return false;
    }

    // Time range filters (observedAt)
    if (query.filters.observedFrom) {
      const from = new Date(query.filters.observedFrom);
      const observed = new Date(p.observedAt);
      if (!Number.isNaN(from.getTime()) && observed < from) return false;
    }

    if (query.filters.observedTo) {
      const to = new Date(query.filters.observedTo);
      const observed = new Date(p.observedAt);
      if (!Number.isNaN(to.getTime()) && observed > to) return false;
    }

    return true;
  }

  /**
   * Filters a list of Qdrant results to compatible candidates only.
   * Returns both the compatible results and the total count for provenance.
   */
  filterCompatible(
    results: QdrantSearchResult[],
    query: HistoricalSimilarityQuery,
  ): {
    readonly compatible: QdrantSearchResult[];
    readonly totalRetrieved: number;
    readonly totalCompatible: number;
  } {
    const compatible = results.filter((r) => this.isCompatible(r, query));

    return {
      compatible,
      totalRetrieved: results.length,
      totalCompatible: compatible.length,
    };
  }
}
