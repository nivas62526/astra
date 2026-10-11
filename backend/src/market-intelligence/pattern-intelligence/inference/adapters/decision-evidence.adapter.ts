/**
 * ASTRA 006H-T — Decision Evidence Adapter
 *
 * Converts a successful InferenceResult into an EvidenceSignal[]
 * compatible with the existing 006E orchestrator.
 *
 * The adapter must:
 *   - Convert 006H InferenceEvidence → 006E EvidenceSignal
 *   - Keep 006E unchanged
 *   - NOT duplicate fusion, conflict, confidence, scenario, risk, uncertainty,
 *     or decision-state logic
 *
 * Architecture:
 *   006H → EvidenceSignal[] → existing 006E orchestrator
 *
 * If inference was not successful:
 *   Returns empty array (006E receives no fabricated evidence)
 */

import { EvidenceSignal } from '../../decision/decision-model.types';
import {
  InferenceEvidence,
  InferenceResult,
} from '../inference.types';

// ---------------------------------------------------------------------------
// Adapter result
// ---------------------------------------------------------------------------

export interface DecisionEvidenceAdapterResult {
  readonly signals: readonly EvidenceSignal[];
  readonly adapted: boolean;
  readonly reason: string | null;
}

// ---------------------------------------------------------------------------
// Decision Evidence Adapter
// ---------------------------------------------------------------------------

export class DecisionEvidenceAdapter {
  /**
   * Convert an inference result into EvidenceSignal[] for 006E.
   *
   * If inference failed or has no evidence:
   *   Returns empty array — 006E receives no fabricated evidence.
   *
   * If inference succeeded with valid evidence:
   *   Returns [EvidenceSignal] — exactly one per model.
   *
   * Failure ≠ NEUTRAL. Failure means no evidence.
   */
  adapt(result: InferenceResult): DecisionEvidenceAdapterResult {
    // Only successful inference with evidence contributes to 006E
    if (!result.success || result.evidence === null) {
      return Object.freeze({
        signals: Object.freeze([]),
        adapted: false,
        reason: result.success
          ? 'No evidence in result'
          : `Inference failed: ${result.errors.map(e => e.code).join(', ')}`,
      });
    }

    const signal = this.convertToSignal(result.evidence);

    return Object.freeze({
      signals: Object.freeze([signal]),
      adapted: true,
      reason: null,
    });
  }

  /**
   * Convert InferenceEvidence → EvidenceSignal (006E contract).
   *
   * The shapes are structurally compatible by design.
   */
  private convertToSignal(evidence: InferenceEvidence): EvidenceSignal {
    return Object.freeze({
      id: evidence.id,
      source: evidence.source,
      category: evidence.category,
      direction: evidence.direction,
      strength: evidence.strength,
      confidence: evidence.confidence,
      reliability: evidence.reliability,
      dataQuality: evidence.dataQuality,
      timestamp: evidence.timestamp,
      timeframe: evidence.timeframe,
      provenance: evidence.provenance,
    });
  }
}
