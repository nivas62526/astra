import { DecisionDirection } from './decision-model.types';

// ---------------------------------------------------------------------------
// Historical match — a single comparable pattern from 006C memory
// ---------------------------------------------------------------------------

export interface HistoricalMatch {
  readonly patternId: string;

  /** How similar this historical pattern is to the current one ∈ [0,1]. */
  readonly similarity: number;

  /** The direction the market moved AFTER this historical pattern. */
  readonly outcomeDirection: DecisionDirection;

  /** Strength of the outcome ∈ [0,1]. */
  readonly outcomeStrength: number;

  /** The market regime when this pattern occurred. */
  readonly regime: string;

  /** The timeframe of the historical observation. */
  readonly timeframe: string;

  /** Quality of the historical record ∈ [0,1]. */
  readonly dataQuality: number;
}

// ---------------------------------------------------------------------------
// Historical calibration input
// ---------------------------------------------------------------------------

export interface HistoricalCalibrationInput {
  /** Current fusion direction. */
  readonly currentDirection: DecisionDirection;

  /** Current market regime. */
  readonly currentRegime: string;

  /** Current timeframe. */
  readonly currentTimeframe: string;

  /** Historical matches from 006C memory. */
  readonly historicalMatches: readonly HistoricalMatch[];
}

// ---------------------------------------------------------------------------
// Historical calibration result
// ---------------------------------------------------------------------------

export interface HistoricalCalibrationResult {
  /** Number of historical matches considered. */
  readonly sampleSize: number;

  /** Number of matches that survived quality/compatibility filters. */
  readonly qualifiedSampleSize: number;

  /**
   * How much the historical evidence agrees with the current direction.
   * ∈ [0,1].  0.5 = neutral, >0.5 = agrees, <0.5 = disagrees.
   */
  readonly historicalAgreement: number;

  /**
   * Consistency of historical outcomes ∈ [0,1].
   * High = outcomes were consistent; low = mixed results.
   */
  readonly outcomeConsistency: number;

  /** Overall reliability of the historical calibration ∈ [0,1]. */
  readonly historicalReliability: number;

  /** Regime compatibility score ∈ [0,1]. */
  readonly regimeCompatibility: number;

  /** Timeframe compatibility score ∈ [0,1]. */
  readonly timeframeCompatibility: number;

  /**
   * Overall calibration influence ∈ [0,1].
   * How much historical evidence should affect the decision.
   * Low sample size, low quality, or regime mismatch → low influence.
   */
  readonly calibrationInfluence: number;

  /**
   * Whether historical evidence agrees or conflicts with current.
   */
  readonly agreesWithCurrent: boolean;

  /** Human-readable factors. */
  readonly factors: readonly string[];
}
