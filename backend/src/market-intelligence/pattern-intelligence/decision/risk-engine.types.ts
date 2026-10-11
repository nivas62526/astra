import {
  DecisionContradiction,
  DecisionRisk,
  DecisionUncertainty,
  EvidenceSignal,
  RiskLevel,
  UncertaintyLevel,
} from './decision-model.types';
import { ConfidenceCalculationResult } from './confidence-engine.types';
import { SignalFusionResult } from './signal-fusion.types';
import { ScenarioEngineResult } from './scenario-engine.types';

// ---------------------------------------------------------------------------
// Risk context — external market/data conditions provided by the caller.
// These are the boolean flags the contract already defines.
// ---------------------------------------------------------------------------

export interface RiskContext {
  readonly highVolatility: boolean;
  readonly lowLiquidity: boolean;
  readonly conflictingSignals: boolean;
  readonly insufficientHistory: boolean;
  readonly staleData: boolean;
  readonly missingFeatures: boolean;
  readonly regimeTransition: boolean;
  readonly eventRisk: boolean;
}

// ---------------------------------------------------------------------------
// Risk + Uncertainty Engine input
// ---------------------------------------------------------------------------

export interface RiskUncertaintyEngineInput {
  readonly evidence: readonly EvidenceSignal[];
  readonly fusion: SignalFusionResult;
  readonly contradictions: readonly DecisionContradiction[];
  readonly confidence: ConfidenceCalculationResult;
  readonly scenarios: ScenarioEngineResult;
  readonly riskContext: RiskContext;
}

// ---------------------------------------------------------------------------
// Internal risk breakdown — multi-dimensional before aggregation
// ---------------------------------------------------------------------------

export interface RiskBreakdown {
  /** Market conditions risk: volatility, liquidity, regime. */
  readonly marketRisk: number;

  /** Data quality risk: stale, missing, insufficient history. */
  readonly dataRisk: number;

  /** Model/evidence risk: conflicting signals, weak evidence. */
  readonly modelRisk: number;

  /** External event risk. */
  readonly eventRisk: number;
}

// ---------------------------------------------------------------------------
// Internal uncertainty breakdown
// ---------------------------------------------------------------------------

export interface UncertaintyBreakdown {
  /** How uncertain is the evidence coverage / quality? */
  readonly evidenceUncertainty: number;

  /** How uncertain is the underlying data? */
  readonly dataUncertainty: number;

  /** How uncertain is the historical calibration? */
  readonly historicalUncertainty: number;

  /** How uncertain is the regime classification? */
  readonly regimeUncertainty: number;

  /** How contested / uncertain are the generated scenarios? */
  readonly scenarioUncertainty: number;

  /** How uncertain is the model's overall assessment? */
  readonly modelUncertainty: number;
}

// ---------------------------------------------------------------------------
// Risk + Uncertainty Engine result
// ---------------------------------------------------------------------------

export interface RiskUncertaintyEngineResult {
  readonly risk: DecisionRisk;
  readonly uncertainty: DecisionUncertainty;

  /** Internal breakdowns for provenance / debugging. */
  readonly riskBreakdown: RiskBreakdown;
  readonly uncertaintyBreakdown: UncertaintyBreakdown;
}
