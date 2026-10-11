import {
  DecisionDirection,
  EvidenceSignal,
} from './decision-model.types';

export interface FusedEvidenceContribution {
  readonly evidenceId: string;
  readonly direction: DecisionDirection;
  readonly effectiveWeight: number;
  readonly signedContribution: number;
}

export interface SignalFusionResult {
  readonly direction: DecisionDirection;
  readonly bullishScore: number;
  readonly bearishScore: number;
  readonly neutralScore: number;
  readonly totalEvidenceWeight: number;
  readonly netScore: number;
  readonly directionalStrength: number;
  readonly contributions: readonly FusedEvidenceContribution[];
  readonly evidenceCount: number;
}