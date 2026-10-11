import {
  DecisionDirection,
  DecisionRisk,
  DecisionState,
  DecisionStrength,
  DecisionUncertainty,
} from './decision-model.types';
import { ConfidenceCalculationResult } from './confidence-engine.types';
import { SignalFusionResult } from './signal-fusion.types';
import { ScenarioEngineResult } from './scenario-engine.types';
import { RiskUncertaintyEngineResult } from './risk-engine.types';

// ---------------------------------------------------------------------------
// Decision State Engine input
// ---------------------------------------------------------------------------

export interface DecisionStateEngineInput {
  readonly fusion: SignalFusionResult;
  readonly confidence: ConfidenceCalculationResult;
  readonly scenarios: ScenarioEngineResult;
  readonly riskUncertainty: RiskUncertaintyEngineResult;
}

// ---------------------------------------------------------------------------
// Decision State Engine result
// ---------------------------------------------------------------------------

export interface DecisionStateEngineResult {
  readonly decisionState: DecisionState;
  readonly direction: DecisionDirection;
  readonly strength: DecisionStrength;

  /** Internal classification metadata for provenance. */
  readonly classification: DecisionClassification;
}

export interface DecisionClassification {
  /** Which hierarchy level was reached. */
  readonly level: number;

  /** Human-readable reason for the final state. */
  readonly reason: string;

  /** Individual gate results that determined conviction eligibility. */
  readonly convictionGates: ConvictionGates;
}

export interface ConvictionGates {
  readonly sufficientEvidence: boolean;
  readonly meaningfulDirection: boolean;
  readonly acceptableConflict: boolean;
  readonly highConfidence: boolean;
  readonly acceptableRisk: boolean;
  readonly acceptableUncertainty: boolean;
  readonly validScenario: boolean;
}
