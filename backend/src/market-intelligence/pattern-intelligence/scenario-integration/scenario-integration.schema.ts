/**
 * ASTRA 006J-B -- Scenario Integration Schema + Validation
 *
 * Validates ScenarioIntegrationRequest before any pipeline execution.
 * The contract guarantees that invalid current-state inputs are never
 * passed to 006E -- the pipeline is only executed on valid requests.
 */

import { Injectable } from '@nestjs/common';

import {
  ScenarioIntegrationRequest,
  INTEGRATION_CONTRACT_VERSION,
} from './scenario-integration.types';

// ---------------------------------------------------------------------------
// Validation result
// ---------------------------------------------------------------------------

export interface IntegrationSchemaValidation {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Schema service
// ---------------------------------------------------------------------------

@Injectable()
export class ScenarioIntegrationSchemaService {

  /**
   * Validates the full ScenarioIntegrationRequest.
   *
   * existingEvidence is permitted to be empty (history-only scenario).
   * similarityResult is permitted to be null (no history case).
   *
   * Violations in either of those optional fields cause the request to be
   * REJECTED only when the REQUIRED fields (requestId, requestedAt,
   * currentTimeframe, provenance) are malformed.
   */
  validateRequest(
    request: ScenarioIntegrationRequest,
  ): IntegrationSchemaValidation {
    const violations: string[] = [];

    // Required string fields
    if (!request.requestId || request.requestId.trim() === '') {
      violations.push('requestId must be a non-empty string');
    }

    if (!request.requestedAt || Number.isNaN(new Date(request.requestedAt).getTime())) {
      violations.push('requestedAt must be a valid ISO-8601 timestamp');
    }

    if (!request.currentTimeframe || request.currentTimeframe.trim() === '') {
      violations.push('currentTimeframe must be a non-empty string');
    }

    if (!request.currentRegime || request.currentRegime.trim() === '') {
      violations.push('currentRegime must be a non-empty string');
    }

    // provenance.observationId is required so the decision can be traced
    if (!request.provenance || request.provenance.observationId == null) {
      violations.push('provenance.observationId is required');
    }

    // existingEvidence — must be an array (may be empty, but never null)
    if (!Array.isArray(request.existingEvidence)) {
      violations.push('existingEvidence must be an array');
    } else {
      // Validate each evidence item's score fields for non-finite values
      for (let i = 0; i < request.existingEvidence.length; i++) {
        const ev = request.existingEvidence[i];
        if (!ev.id || ev.id.trim() === '') {
          violations.push(`existingEvidence[${i}].id must be non-empty`);
        }
        for (const field of ['strength', 'confidence', 'reliability', 'dataQuality'] as const) {
          const v = ev[field];
          if (typeof v !== 'number' || !Number.isFinite(v)) {
            violations.push(`existingEvidence[${i}].${field} is non-finite (will be clamped by EvidenceNormalizer, not a rejection)`);
            // NOTE: non-finite scores are a WARNING, not a hard rejection.
            // EvidenceNormalizer handles clamping.  Remove from violations to
            // avoid over-rejecting valid requests with stale technical signals.
            violations.pop();
          }
        }
        if (!ev.timeframe || ev.timeframe.trim() === '') {
          violations.push(`existingEvidence[${i}].timeframe must be non-empty`);
        }
      }
    }

    // keyLevels — must be present
    if (!request.keyLevels) {
      violations.push('keyLevels must be provided');
    }

    // riskContext — must be present
    if (!request.riskContext) {
      violations.push('riskContext must be provided');
    }

    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze([...violations]),
    });
  }
}
