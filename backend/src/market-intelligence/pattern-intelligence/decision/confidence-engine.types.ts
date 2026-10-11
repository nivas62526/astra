import { DecisionContradiction, EvidenceSignal } from './decision-model.types';
import { SignalFusionResult } from './signal-fusion.types';

export interface ConfidenceCalculationInput {
  readonly evidence: readonly EvidenceSignal[];
  readonly fusion: SignalFusionResult;
  readonly contradictions: readonly DecisionContradiction[];
}

export interface ConfidenceCalculationResult {
  readonly confidence: number;
  readonly baseConfidence: number;
  readonly directionalStrength: number;
  readonly conflictPenalty: number;
  readonly evidenceQuality: number;
  readonly evidenceCount: number;
}
