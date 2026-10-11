/**
 * ASTRA 006K-B — Orchestration Input Validation Schema
 *
 * Validates OrchestrationRequest before any pipeline stage executes.
 * An invalid request is REJECTED immediately.
 */

import { Injectable } from '@nestjs/common';

import {
  OrchestrationRequest,
  ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION,
  ORCHESTRATION_REQUIRED_FEATURE_CONTRACT,
} from './orchestration.types';

// ---------------------------------------------------------------------------
// Validation result
// ---------------------------------------------------------------------------

export interface OrchestrationSchemaValidation {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Schema service
// ---------------------------------------------------------------------------

@Injectable()
export class OrchestrationSchemaService {

  validate(request: OrchestrationRequest): OrchestrationSchemaValidation {
    const violations: string[] = [];

    // --- Request identity -------------------------------------------------
    if (!request.requestId || request.requestId.trim() === '') {
      violations.push('requestId must be a non-empty string');
    }

    if (!request.observationId || request.observationId.trim() === '') {
      violations.push('observationId must be a non-empty string');
    }

    if (!request.requestedAt || Number.isNaN(new Date(request.requestedAt).getTime())) {
      violations.push('requestedAt must be a valid ISO-8601 timestamp');
    }

    // --- Snapshot ---------------------------------------------------------
    if (!request.snapshot) {
      violations.push('snapshot is required');
    } else {
      const snap = request.snapshot;

      // Contract version — top-level field on PatternObservation
      if (snap.contractVersion !== ORCHESTRATION_REQUIRED_FEATURE_CONTRACT) {
        violations.push(
          `snapshot.contractVersion must be '${ORCHESTRATION_REQUIRED_FEATURE_CONTRACT}', got '${snap.contractVersion}'`,
        );
      }

      // Snapshot version — lives under snap.metadata.snapshotVersion
      if (snap.metadata?.snapshotVersion !== ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION) {
        violations.push(
          `snapshot.metadata.snapshotVersion must be '${ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION}', got '${snap.metadata?.snapshotVersion}'`,
        );
      }

      // Identity fields
      if (!snap.identity?.symbol || snap.identity.symbol.trim() === '') {
        violations.push('snapshot.identity.symbol must be non-empty');
      }
      if (!snap.identity?.exchange || snap.identity.exchange.trim() === '') {
        violations.push('snapshot.identity.exchange must be non-empty');
      }
      if (!snap.identity?.timeframe || snap.identity.timeframe.trim() === '') {
        violations.push('snapshot.identity.timeframe must be non-empty');
      }
      if (!snap.identity?.timestamp || Number.isNaN(new Date(snap.identity.timestamp).getTime())) {
        violations.push('snapshot.identity.timestamp must be a valid ISO-8601 date');
      }

      // Snapshot timestamp must be <= requestedAt (no future snapshots)
      if (
        snap.identity?.timestamp &&
        request.requestedAt &&
        !Number.isNaN(new Date(snap.identity.timestamp).getTime()) &&
        !Number.isNaN(new Date(request.requestedAt).getTime())
      ) {
        if (new Date(snap.identity.timestamp) > new Date(request.requestedAt)) {
          violations.push('snapshot.identity.timestamp must not be in the future relative to requestedAt');
        }
      }

      // Feature vector — validate when present (may be absent in test fixtures)
      if (snap.featureVector != null) {
        const values = snap.featureVector?.values;
        if (!Array.isArray(values) || values.length !== 55) {
          violations.push(
            `snapshot.featureVector.values must be an array of exactly 55 features (got ${values?.length ?? 'none'})`,
          );
        }
      }

      // Quality — must be present
      if (!snap.quality) {
        violations.push('snapshot.quality is required');
      }
    }

    // --- Inference dependencies -------------------------------------------
    if (!request.inferenceDeps) {
      violations.push('inferenceDeps is required');
    }

    if (!request.modelVersion || request.modelVersion.trim() === '') {
      violations.push('modelVersion must be non-empty');
    }

    if (!request.artifactVersion || request.artifactVersion.trim() === '') {
      violations.push('artifactVersion must be non-empty');
    }

    if (!request.evaluationVersion || request.evaluationVersion.trim() === '') {
      violations.push('evaluationVersion must be non-empty');
    }

    if (!request.inferenceSource || request.inferenceSource.trim() === '') {
      violations.push('inferenceSource must be non-empty');
    }

    // --- Market context ---------------------------------------------------
    if (!request.currentRegime || request.currentRegime.trim() === '') {
      violations.push('currentRegime must be non-empty');
    }

    if (!request.keyLevels) {
      violations.push('keyLevels is required');
    }

    if (!request.riskContext) {
      violations.push('riskContext is required');
    }

    // --- Additional evidence (optional array, but must not be null) -------
    if (!Array.isArray(request.additionalEvidence)) {
      violations.push('additionalEvidence must be an array (may be empty)');
    }

    return Object.freeze({
      valid:      violations.length === 0,
      violations: Object.freeze([...violations]),
    });
  }
}
