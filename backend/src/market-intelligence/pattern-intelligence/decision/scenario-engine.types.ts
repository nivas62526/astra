import {
  DecisionContradiction,
  DecisionDirection,
  DecisionScenario,
  EvidenceSignal,
} from './decision-model.types';
import { ConfidenceCalculationResult } from './confidence-engine.types';
import { SignalFusionResult } from './signal-fusion.types';

// ---------------------------------------------------------------------------
// Scenario template — the archetypes ASTRA can instantiate
// ---------------------------------------------------------------------------

export type ScenarioArchetype =
  | 'BULLISH_CONTINUATION'
  | 'BULLISH_BREAKOUT'
  | 'BEARISH_REJECTION'
  | 'BEARISH_BREAKDOWN'
  | 'NEUTRAL_CONSOLIDATION';

// ---------------------------------------------------------------------------
// Scenario candidate — internal, pre-scored
// ---------------------------------------------------------------------------

export interface ScenarioCandidate {
  readonly archetype: ScenarioArchetype;
  readonly direction: DecisionDirection;

  /** Raw relevance before normalization (higher = more plausible). */
  readonly rawScore: number;

  readonly trigger: string;
  readonly confirmation: string;
  readonly targetZone: string | null;
  readonly invalidation: string | null;

  readonly supportingEvidenceIds: readonly string[];
  readonly conflictingEvidenceIds: readonly string[];
}

// ---------------------------------------------------------------------------
// Scored scenario — candidate after scoring + normalization
// ---------------------------------------------------------------------------

export interface ScoredScenario {
  readonly candidate: ScenarioCandidate;

  /** Normalized likelihood ∈ [0,1]. All scenario likelihoods sum to 1. */
  readonly likelihood: number;

  /** Rank among peers — 1 = most likely. */
  readonly rank: number;
}

// ---------------------------------------------------------------------------
// Scenario engine input
// ---------------------------------------------------------------------------

export interface ScenarioEngineInput {
  readonly evidence: readonly EvidenceSignal[];
  readonly fusion: SignalFusionResult;
  readonly contradictions: readonly DecisionContradiction[];
  readonly confidence: ConfidenceCalculationResult;
}

// ---------------------------------------------------------------------------
// Scenario engine result
// ---------------------------------------------------------------------------

export interface ScenarioEngineResult {
  /** Public scenarios matching the AstraDecision contract. */
  readonly scenarios: readonly DecisionScenario[];

  /** Internal competition metadata. */
  readonly competition: ScenarioCompetition;
}

export interface ScenarioCompetition {
  readonly candidateCount: number;
  readonly primaryDirection: DecisionDirection;

  /** Likelihood of the dominant scenario. */
  readonly dominance: number;

  /** True when no single scenario exceeds the dominance threshold (0.50). */
  readonly isContested: boolean;

  /** The scored candidates in rank order — for debugging / provenance. */
  readonly ranked: readonly ScoredScenario[];
}
