import {
  EvidenceCategory,
  EvidenceDirection,
  EvidenceSignal,
} from './decision-model.types';

export interface RawEvidenceInput {
  readonly id: string;
  readonly source: string;
  readonly category: EvidenceCategory;
  readonly direction: EvidenceDirection;

  /**
   * Source systems may provide these values on different scales.
   * 0-1 is the canonical output scale.
   */
  readonly strength: number;
  readonly confidence: number;
  readonly reliability: number;
  readonly dataQuality: number;

  readonly timestamp: string;
  readonly timeframe: string;
  readonly provenance: string;
}

export interface EvidenceNormalizationResult {
  readonly evidence: EvidenceSignal;
  readonly normalized: boolean;
  readonly issues: readonly string[];
}