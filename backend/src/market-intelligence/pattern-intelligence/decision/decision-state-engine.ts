import {
  DecisionDirection,
  DecisionState,
  DecisionStrength,
} from './decision-model.types';
import {
  ConvictionGates,
  DecisionClassification,
  DecisionStateEngineInput,
  DecisionStateEngineResult,
} from './decision-state-engine.types';

// ---------------------------------------------------------------------------
// Thresholds — deliberately strict for HIGH_CONVICTION
// ---------------------------------------------------------------------------

/** Minimum directional strength to consider evidence meaningful. */
const MIN_DIRECTIONAL_STRENGTH = 0.10;

/** Minimum evidence count to escape INSUFFICIENT_EVIDENCE. */
const MIN_EVIDENCE_COUNT = 1;

/**
 * When the ratio of weaker-to-stronger directional score exceeds
 * this threshold, the state is CONFLICTED rather than directional.
 */
const CONFLICT_RATIO_THRESHOLD = 0.85;

/**
 * Strength thresholds — mapped from directional strength.
 */
const STRENGTH_THRESHOLDS = Object.freeze({
  weak: 0.20,
  moderate: 0.45,
  strong: 0.70,
});

// ---------------------------------------------------------------------------
// HIGH_CONVICTION gates — every single one must pass
// ---------------------------------------------------------------------------

const CONVICTION_GATES = Object.freeze({
  /** Minimum confidence to qualify. */
  minConfidence: 0.65,

  /** Maximum contradiction severity to qualify. */
  maxConflictSeverity: 0.50,

  /** Maximum risk score to qualify. */
  maxRiskScore: 0.55,

  /** Maximum uncertainty score to qualify. */
  maxUncertaintyScore: 0.55,

  /** Minimum directional strength. */
  minDirectionalStrength: 0.50,

  /** Minimum scenario count — at least one valid scenario must exist. */
  minScenarioCount: 1,
});

// ---------------------------------------------------------------------------
// Decision State Engine
// ---------------------------------------------------------------------------

export class DecisionStateEngine {
  /**
   * Determine the final decision state by walking the hierarchy:
   *
   *   Level 0 — INSUFFICIENT_EVIDENCE
   *   Level 1 — NEUTRAL
   *   Level 2 — CONFLICTED
   *   Level 3 — BULLISH / BEARISH
   *   Level 4 — HIGH_CONVICTION_BULLISH / HIGH_CONVICTION_BEARISH
   *
   * HIGH_CONVICTION is deliberately difficult to achieve.  It requires
   * ALL conviction gates to pass simultaneously:
   *   ✓ strong directional evidence
   *   ✓ high confidence
   *   ✓ acceptable conflict
   *   ✓ acceptable risk
   *   ✓ acceptable uncertainty
   *   ✓ valid scenario
   */
  evaluate(
    input: DecisionStateEngineInput,
  ): DecisionStateEngineResult {
    // -------------------------------------------------------------------
    // Level 0 — Insufficient evidence
    // -------------------------------------------------------------------
    if (this.isInsufficientEvidence(input)) {
      return this.buildResult(
        'INSUFFICIENT_EVIDENCE',
        'UNKNOWN',
        'NONE',
        0,
        'No usable directional evidence available',
        input,
      );
    }

    // -------------------------------------------------------------------
    // Level 1 — Determine raw direction from fusion
    // -------------------------------------------------------------------
    const direction = input.fusion.direction;

    if (direction === 'UNKNOWN') {
      return this.buildResult(
        'INSUFFICIENT_EVIDENCE',
        'UNKNOWN',
        'NONE',
        0,
        'Fusion direction is UNKNOWN',
        input,
      );
    }

    if (direction === 'NEUTRAL') {
      return this.buildResult(
        'NEUTRAL',
        'NEUTRAL',
        this.resolveStrength(input.fusion.directionalStrength),
        1,
        'Evidence is neutral — no meaningful directional advantage',
        input,
      );
    }

    // -------------------------------------------------------------------
    // Level 2 — Check for CONFLICTED
    // -------------------------------------------------------------------
    if (this.isConflicted(input)) {
      return this.buildResult(
        'CONFLICTED',
        direction,
        this.resolveStrength(input.fusion.directionalStrength),
        2,
        'Significant contradiction between bullish and bearish evidence',
        input,
      );
    }

    // -------------------------------------------------------------------
    // Level 3 — Directional state established (BULLISH / BEARISH)
    // -------------------------------------------------------------------
    const strength = this.resolveStrength(
      input.fusion.directionalStrength,
    );

    // -------------------------------------------------------------------
    // Level 4 — Attempt HIGH_CONVICTION
    // -------------------------------------------------------------------
    const gates = this.evaluateConvictionGates(input);
    const allGatesPass = this.allGatesPass(gates);

    if (allGatesPass && direction === 'BULLISH') {
      return this.buildResult(
        'HIGH_CONVICTION_BULLISH',
        'BULLISH',
        strength,
        4,
        'All conviction gates passed for bullish direction',
        input,
      );
    }

    if (allGatesPass && direction === 'BEARISH') {
      return this.buildResult(
        'HIGH_CONVICTION_BEARISH',
        'BEARISH',
        strength,
        4,
        'All conviction gates passed for bearish direction',
        input,
      );
    }

    // -------------------------------------------------------------------
    // Remain at Level 3
    // -------------------------------------------------------------------
    const state: DecisionState =
      direction === 'BULLISH' ? 'BULLISH' : 'BEARISH';

    return this.buildResult(
      state,
      direction,
      strength,
      3,
      `Directional state established but high conviction not achieved`,
      input,
    );
  }

  // =========================================================================
  // Level 0 — Insufficient evidence check
  // =========================================================================

  private isInsufficientEvidence(
    input: DecisionStateEngineInput,
  ): boolean {
    // No evidence at all
    if (input.fusion.evidenceCount < MIN_EVIDENCE_COUNT) {
      return true;
    }

    // Total evidence weight is zero (all UNKNOWN or zero-weight)
    if (input.fusion.totalEvidenceWeight === 0) {
      return true;
    }

    return false;
  }

  // =========================================================================
  // Level 2 — Conflict check
  // =========================================================================

  /**
   * CONFLICTED when bullish and bearish scores are very close.
   * Uses ratio of weaker/stronger directional score.
   */
  private isConflicted(
    input: DecisionStateEngineInput,
  ): boolean {
    const bull = input.fusion.bullishScore;
    const bear = input.fusion.bearishScore;

    // No opposition → not conflicted
    if (bull === 0 || bear === 0) {
      return false;
    }

    const stronger = Math.max(bull, bear);
    const weaker = Math.min(bull, bear);

    if (stronger === 0) return false;

    const ratio = weaker / stronger;
    return ratio >= CONFLICT_RATIO_THRESHOLD;
  }

  // =========================================================================
  // Level 4 — Conviction gates
  // =========================================================================

  private evaluateConvictionGates(
    input: DecisionStateEngineInput,
  ): ConvictionGates {
    const sufficientEvidence =
      input.fusion.evidenceCount >= MIN_EVIDENCE_COUNT &&
      input.fusion.totalEvidenceWeight > 0;

    const meaningfulDirection =
      input.fusion.directionalStrength >=
      CONVICTION_GATES.minDirectionalStrength;

    const acceptableConflict =
      this.maxContradictionSeverity(input) <=
      CONVICTION_GATES.maxConflictSeverity;

    const highConfidence =
      this.clamp(input.confidence.confidence) >=
      CONVICTION_GATES.minConfidence;

    const acceptableRisk =
      this.clamp(input.riskUncertainty.risk.score) <=
      CONVICTION_GATES.maxRiskScore;

    const acceptableUncertainty =
      this.clamp(input.riskUncertainty.uncertainty.score) <=
      CONVICTION_GATES.maxUncertaintyScore;

    const validScenario =
      input.scenarios.scenarios.length >=
      CONVICTION_GATES.minScenarioCount;

    return {
      sufficientEvidence,
      meaningfulDirection,
      acceptableConflict,
      highConfidence,
      acceptableRisk,
      acceptableUncertainty,
      validScenario,
    };
  }

  private allGatesPass(gates: ConvictionGates): boolean {
    return (
      gates.sufficientEvidence &&
      gates.meaningfulDirection &&
      gates.acceptableConflict &&
      gates.highConfidence &&
      gates.acceptableRisk &&
      gates.acceptableUncertainty &&
      gates.validScenario
    );
  }

  // =========================================================================
  // Strength resolution
  // =========================================================================

  private resolveStrength(
    directionalStrength: number,
  ): DecisionStrength {
    const s = this.clamp(directionalStrength);
    if (s >= STRENGTH_THRESHOLDS.strong) return 'EXTREME';
    if (s >= STRENGTH_THRESHOLDS.moderate) return 'STRONG';
    if (s >= STRENGTH_THRESHOLDS.weak) return 'MODERATE';
    if (s > 0) return 'WEAK';
    return 'NONE';
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  private maxContradictionSeverity(
    input: DecisionStateEngineInput,
  ): number {
    const contradictions =
      input.scenarios.competition.ranked.length > 0
        ? input.fusion.bullishScore > 0 && input.fusion.bearishScore > 0
          ? Math.min(input.fusion.bullishScore, input.fusion.bearishScore) /
            Math.max(input.fusion.bullishScore, input.fusion.bearishScore)
          : 0
        : 0;

    // Also check actual riskUncertainty model risk breakdown for conflict info
    // We use the conflict penalty from confidence as the proxy for max severity
    // conflictPenalty = 1 - 0.5 * maxSeverity → maxSeverity = 2 * (1 - penalty)
    const severityFromPenalty = this.clamp(
      2 * (1 - this.clamp(input.confidence.conflictPenalty)),
    );

    return Math.max(contradictions, severityFromPenalty);
  }

  private buildResult(
    decisionState: DecisionState,
    direction: DecisionDirection,
    strength: DecisionStrength,
    level: number,
    reason: string,
    input: DecisionStateEngineInput,
  ): DecisionStateEngineResult {
    const convictionGates =
      level >= 3
        ? this.evaluateConvictionGates(input)
        : {
            sufficientEvidence: level > 0,
            meaningfulDirection: level > 1,
            acceptableConflict: false,
            highConfidence: false,
            acceptableRisk: false,
            acceptableUncertainty: false,
            validScenario: false,
          };

    const classification: DecisionClassification = {
      level,
      reason,
      convictionGates,
    };

    return Object.freeze({
      decisionState,
      direction,
      strength,
      classification: Object.freeze({
        ...classification,
        convictionGates: Object.freeze(classification.convictionGates),
      }),
    });
  }

  private clamp(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
  }
}
