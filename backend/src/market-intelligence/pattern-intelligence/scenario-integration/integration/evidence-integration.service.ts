/**
 * ASTRA 006J-F -- Evidence Integration Service
 *
 * Combines existing (technical/model/pattern) evidence with
 * 006I historical evidence to produce the final rawEvidence[]
 * for DecisionPipelineInput.
 *
 * Rules:
 *   - Conflicts are PRESERVED, not resolved (006E owns resolution)
 *   - UNKNOWN direction historical evidence is included as-is
 *   - Duplicate IDs: first occurrence wins (deterministic)
 *   - Empty existing evidence + no history → empty array (006E handles)
 *   - Historical evidence injected LAST (lower positional priority, same weight semantics)
 */

import { Injectable } from '@nestjs/common';

import { RawEvidenceInput } from '../../decision/evidence-normalization.types';

@Injectable()
export class EvidenceIntegrationService {

  /**
   * Merges existing evidence with optional historical evidence.
   *
   * @param existingEvidence  Non-historical evidence from caller.
   * @param historicalEvidence  Historical evidence from 006I (may be null).
   * @returns Deduplicated, ordered combined evidence array.
   */
  merge(
    existingEvidence: readonly RawEvidenceInput[],
    historicalEvidence: RawEvidenceInput | null,
  ): readonly RawEvidenceInput[] {
    const seen = new Set<string>();
    const merged: RawEvidenceInput[] = [];

    // Existing evidence first
    for (const ev of existingEvidence) {
      if (ev.id && !seen.has(ev.id)) {
        seen.add(ev.id);
        merged.push(ev);
      }
    }

    // Historical evidence last — only if valid
    if (historicalEvidence && historicalEvidence.id && !seen.has(historicalEvidence.id)) {
      seen.add(historicalEvidence.id);
      merged.push(historicalEvidence);
    }

    return Object.freeze([...merged]);
  }
}
