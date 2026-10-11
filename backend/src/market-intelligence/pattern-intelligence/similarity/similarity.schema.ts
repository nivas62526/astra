/**
 * ASTRA 006I-B -- Similarity Schema + Validation
 *
 * Validates queries and historical records before any scoring occurs.
 * All scoring services receive only pre-validated inputs.
 */

import { Injectable } from '@nestjs/common';

import {
  validatePatternObservation,
} from '../features/pattern-observation.validator';

import {
  HistoricalPatternMemoryRecord,
} from '../memory/pattern-memory.types';

import {
  HistoricalSimilarityQuery,
  SIMILARITY_REQUIRED_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_SNAPSHOT_VERSION,
  SIMILARITY_REQUIRED_VECTOR_VERSION,
  SIMILARITY_REQUIRED_VOCABULARY_VERSION,
  SIMILARITY_EXPECTED_VECTOR_SIZE,
} from './similarity.types';

// ---------------------------------------------------------------------------
// Validation result types
// ---------------------------------------------------------------------------

export interface SimilaritySchemaValidation {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Schema service
// ---------------------------------------------------------------------------

@Injectable()
export class SimilaritySchemaService {

  /**
   * Validates the full HistoricalSimilarityQuery including the snapshot.
   *
   * This is called at the start of every similarity pipeline run.
   * Any violation produces CURRENT_SNAPSHOT_INVALID or VECTOR_SCHEMA_INVALID.
   */
  validateQuery(
    query: HistoricalSimilarityQuery,
  ): SimilaritySchemaValidation {
    const violations: string[] = [];

    // 1. Snapshot must be present and pass 006A observation validation
    if (!query.snapshot) {
      violations.push('snapshot is required');
      return this.result(violations);
    }

    const obsResult = validatePatternObservation(query.snapshot);
    if (!obsResult.valid) {
      for (const issue of obsResult.issues) {
        violations.push(`snapshot: ${issue.code} @ ${issue.path} — ${issue.message}`);
      }
    }

    // 2. Snapshot metadata versions
    const meta = query.snapshot.metadata;

    if (meta.contractVersion !== SIMILARITY_REQUIRED_CONTRACT_VERSION) {
      violations.push(
        `snapshot.metadata.contractVersion must be '${SIMILARITY_REQUIRED_CONTRACT_VERSION}', ` +
        `got '${meta.contractVersion}'`,
      );
    }

    if (meta.snapshotVersion !== SIMILARITY_REQUIRED_SNAPSHOT_VERSION) {
      violations.push(
        `snapshot.metadata.snapshotVersion must be '${SIMILARITY_REQUIRED_SNAPSHOT_VERSION}', ` +
        `got '${meta.snapshotVersion}'`,
      );
    }

    if (meta.vectorVersion !== SIMILARITY_REQUIRED_VECTOR_VERSION) {
      violations.push(
        `snapshot.metadata.vectorVersion must be '${SIMILARITY_REQUIRED_VECTOR_VERSION}', ` +
        `got '${meta.vectorVersion}'`,
      );
    }

    if (meta.featureVocabularyVersion !== SIMILARITY_REQUIRED_VOCABULARY_VERSION) {
      violations.push(
        `snapshot.metadata.featureVocabularyVersion must be '${SIMILARITY_REQUIRED_VOCABULARY_VERSION}', ` +
        `got '${meta.featureVocabularyVersion}'`,
      );
    }

    // 3. Feature vector size
    const fv = query.snapshot.featureVector;

    if (fv.values.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `featureVector.values must have ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements, ` +
        `got ${fv.values.length}`,
      );
    }

    if (fv.names.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `featureVector.names must have ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements, ` +
        `got ${fv.names.length}`,
      );
    }

    if (!Array.isArray(fv.availability) || fv.availability.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `featureVector.availability must be an array of ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements`,
      );
    }

    // 4. No NaN / Infinity in feature values
    const invalidValues = fv.values.filter((v) => !Number.isFinite(v));
    if (invalidValues.length > 0) {
      violations.push(
        `featureVector.values contains ${invalidValues.length} non-finite value(s) ` +
        `(NaN or Infinity)`,
      );
    }

    // 5. Query parameters
    if (
      typeof query.candidateLimit !== 'number' ||
      !Number.isInteger(query.candidateLimit) ||
      query.candidateLimit < 1 ||
      query.candidateLimit > 500
    ) {
      violations.push('candidateLimit must be an integer in [1, 500]');
    }

    if (
      typeof query.finalLimit !== 'number' ||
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

    if (
      typeof query.minimumSimilarity !== 'number' ||
      !Number.isFinite(query.minimumSimilarity) ||
      query.minimumSimilarity < 0 ||
      query.minimumSimilarity > 1
    ) {
      violations.push('minimumSimilarity must be a finite number in [0, 1]');
    }

    if (!query.requestId || query.requestId.trim() === '') {
      violations.push('requestId must be a non-empty string');
    }

    if (!query.requestedAt || Number.isNaN(new Date(query.requestedAt).getTime())) {
      violations.push('requestedAt must be a valid ISO-8601 timestamp');
    }

    return this.result(violations);
  }

  /**
   * Validates a historical record before it participates in scoring.
   *
   * Records that fail this check are skipped with HISTORICAL_RECORD_INVALID.
   * A single invalid record does not abort the pipeline.
   */
  validateHistoricalRecord(
    record: HistoricalPatternMemoryRecord,
  ): SimilaritySchemaValidation {
    const violations: string[] = [];

    if (!record.observationId || record.observationId.trim() === '') {
      violations.push('observationId must be non-empty');
    }

    if (!record.observation) {
      violations.push('observation must be present');
      return this.result(violations);
    }

    const fv = record.observation.featureVector;

    if (!fv) {
      violations.push('featureVector is missing from historical record');
      return this.result(violations);
    }

    if (fv.values.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `historical featureVector.values must have ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements, ` +
        `got ${fv.values.length}`,
      );
    }

    if (!Array.isArray(fv.availability) || fv.availability.length !== SIMILARITY_EXPECTED_VECTOR_SIZE) {
      violations.push(
        `historical featureVector.availability must be an array of ${SIMILARITY_EXPECTED_VECTOR_SIZE} elements`,
      );
    }

    const nonFinite = fv.values.filter(
      (v) => !Number.isFinite(v) || v < 0 || v > 1,
    );
    if (nonFinite.length > 0) {
      violations.push(
        `historical featureVector has ${nonFinite.length} invalid value(s): ` +
        `must be finite in [0, 1]`,
      );
    }

    // Must be indexed to participate in similarity
    if (record.vectorIndex.status !== 'INDEXED') {
      violations.push(
        `historical record is not INDEXED (status: ${record.vectorIndex.status})`,
      );
    }

    return this.result(violations);
  }

  /**
   * Validates a raw similarity score.
   *
   * Clamps to [0, 1] with a warning rather than throwing,
   * so a single edge-case record does not crash the pipeline.
   */
  sanitizeScore(
    score: number,
    context: string,
  ): { value: number; clamped: boolean; warning: string | null } {
    if (Number.isNaN(score)) {
      return { value: 0, clamped: true, warning: `${context}: NaN score clamped to 0` };
    }
    if (!Number.isFinite(score)) {
      return { value: 0, clamped: true, warning: `${context}: Infinite score clamped to 0` };
    }
    if (score < 0) {
      return { value: 0, clamped: true, warning: `${context}: Negative score ${score} clamped to 0` };
    }
    if (score > 1) {
      return { value: 1, clamped: true, warning: `${context}: Score ${score} > 1 clamped to 1` };
    }
    return { value: score, clamped: false, warning: null };
  }

  private result(violations: string[]): SimilaritySchemaValidation {
    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze([...violations]),
    });
  }
}
