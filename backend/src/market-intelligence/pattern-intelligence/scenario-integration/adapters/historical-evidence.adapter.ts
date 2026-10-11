/**
 * ASTRA 006J-E -- Historical Evidence Adapter
 *
 * Converts HistoricalSimilarityEvidence → RawEvidenceInput
 * for injection into DecisionPipelineInput.rawEvidence.
 *
 * HistoricalSimilarityEvidence is already an EvidenceSignal superset
 * (all EvidenceSignal fields present at correct types).
 * This adapter extracts the six required RawEvidenceInput fields and
 * passes them directly without modification.
 *
 * The EvidenceNormalizer in 006E handles clamping.
 * This adapter does NOT re-clamp or re-score.
 */

import { Injectable } from '@nestjs/common';

import {
  RawEvidenceInput,
} from '../../decision/evidence-normalization.types';

import {
  HistoricalSimilarityEvidence,
} from '../../similarity/similarity.types';

@Injectable()
export class HistoricalEvidenceAdapter {

  /**
   * Converts 006I evidence to RawEvidenceInput for 006E.
   *
   * The resulting RawEvidenceInput is structurally identical to the
   * EvidenceSignal fields already present in HistoricalSimilarityEvidence.
   * No mathematical transformation is applied.
   */
  toRawEvidence(
    evidence: HistoricalSimilarityEvidence,
  ): RawEvidenceInput {
    return Object.freeze<RawEvidenceInput>({
      id:          evidence.id,
      source:      evidence.source,
      category:    evidence.category,
      direction:   evidence.direction,
      strength:    evidence.strength,
      confidence:  evidence.confidence,
      reliability: evidence.reliability,
      dataQuality: evidence.dataQuality,
      timestamp:   evidence.timestamp,
      timeframe:   evidence.timeframe,
      provenance:  evidence.provenance,
    });
  }
}
