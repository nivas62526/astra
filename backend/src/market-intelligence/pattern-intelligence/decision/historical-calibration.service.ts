import { DecisionDirection } from './decision-model.types';
import {
  HistoricalCalibrationInput,
  HistoricalCalibrationResult,
  HistoricalMatch,
} from './historical-calibration.types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Minimum qualified sample size for meaningful calibration. */
const MIN_MEANINGFUL_SAMPLE = 5;

/** Minimum similarity score for a match to be considered. */
const MIN_SIMILARITY = 0.30;

/** Minimum data quality for a match to be considered. */
const MIN_DATA_QUALITY = 0.20;

/** Maximum calibration influence — historical evidence is calibration, not authority. */
const MAX_CALIBRATION_INFLUENCE = 0.60;

/** Regime match bonus. */
const REGIME_MATCH_WEIGHT = 1.0;

/** Regime mismatch penalty. */
const REGIME_MISMATCH_WEIGHT = 0.35;

/** Timeframe match bonus. */
const TIMEFRAME_MATCH_WEIGHT = 1.0;

/** Timeframe mismatch penalty. */
const TIMEFRAME_MISMATCH_WEIGHT = 0.50;

// ---------------------------------------------------------------------------
// Historical Calibration Service
// ---------------------------------------------------------------------------

export class HistoricalCalibrationService {
  /**
   * Calibrate current decision using historical pattern memory.
   *
   * Pipeline:
   *   1. Filter matches by quality and similarity
   *   2. Score regime compatibility
   *   3. Score timeframe compatibility
   *   4. Calculate weighted historical outcomes
   *   5. Determine agreement with current direction
   *   6. Calculate outcome consistency
   *   7. Calculate historical reliability
   *   8. Determine calibration influence (sample-size aware)
   *   9. Compose result
   *
   * Critical rules:
   *   - Historical evidence NEVER overrides current evidence
   *   - Sample size directly limits calibration influence
   *   - Regime mismatch reduces historical weight
   *   - No future information leakage
   */
  calibrate(
    input: HistoricalCalibrationInput,
  ): HistoricalCalibrationResult {
    // -------------------------------------------------------------------
    // 1. Filter by quality + similarity
    // -------------------------------------------------------------------
    const qualified = this.filterQualified(
      input.historicalMatches,
    );

    // -------------------------------------------------------------------
    // Edge: no qualified matches
    // -------------------------------------------------------------------
    if (qualified.length === 0) {
      return this.emptyResult(input);
    }

    // -------------------------------------------------------------------
    // 2–3. Compatibility scoring
    // -------------------------------------------------------------------
    const regimeCompatibility = this.calculateRegimeCompatibility(
      qualified,
      input.currentRegime,
    );

    const timeframeCompatibility =
      this.calculateTimeframeCompatibility(
        qualified,
        input.currentTimeframe,
      );

    // -------------------------------------------------------------------
    // 4. Weighted historical outcome
    // -------------------------------------------------------------------
    const { agreement, bullishWeight, bearishWeight, neutralWeight } =
      this.calculateHistoricalOutcome(
        qualified,
        input.currentDirection,
        input.currentRegime,
        input.currentTimeframe,
      );

    // -------------------------------------------------------------------
    // 5. Agreement with current
    // -------------------------------------------------------------------
    const agreesWithCurrent = agreement > 0.5;

    // -------------------------------------------------------------------
    // 6. Outcome consistency
    // -------------------------------------------------------------------
    const outcomeConsistency = this.calculateOutcomeConsistency(
      bullishWeight,
      bearishWeight,
      neutralWeight,
    );

    // -------------------------------------------------------------------
    // 7. Historical reliability
    // -------------------------------------------------------------------
    const historicalReliability = this.calculateReliability(
      qualified,
      regimeCompatibility,
      timeframeCompatibility,
      outcomeConsistency,
    );

    // -------------------------------------------------------------------
    // 8. Calibration influence (sample-size limited)
    // -------------------------------------------------------------------
    const calibrationInfluence = this.calculateInfluence(
      qualified.length,
      historicalReliability,
      regimeCompatibility,
    );

    // -------------------------------------------------------------------
    // 9. Factors
    // -------------------------------------------------------------------
    const factors = this.collectFactors(
      input,
      qualified.length,
      regimeCompatibility,
      timeframeCompatibility,
      agreesWithCurrent,
      outcomeConsistency,
    );

    return Object.freeze({
      sampleSize: input.historicalMatches.length,
      qualifiedSampleSize: qualified.length,
      historicalAgreement: this.clamp(agreement),
      outcomeConsistency: this.clamp(outcomeConsistency),
      historicalReliability: this.clamp(historicalReliability),
      regimeCompatibility: this.clamp(regimeCompatibility),
      timeframeCompatibility: this.clamp(timeframeCompatibility),
      calibrationInfluence: this.clamp(calibrationInfluence),
      agreesWithCurrent,
      factors: Object.freeze(factors),
    });
  }

  // =========================================================================
  // Stage 1 — Filter
  // =========================================================================

  private filterQualified(
    matches: readonly HistoricalMatch[],
  ): HistoricalMatch[] {
    return matches.filter(
      (m) =>
        this.clamp(m.similarity) >= MIN_SIMILARITY &&
        this.clamp(m.dataQuality) >= MIN_DATA_QUALITY,
    );
  }

  // =========================================================================
  // Stage 2 — Regime compatibility
  // =========================================================================

  private calculateRegimeCompatibility(
    matches: readonly HistoricalMatch[],
    currentRegime: string,
  ): number {
    if (matches.length === 0) return 0;

    const regimeMatches = matches.filter(
      (m) => m.regime === currentRegime,
    ).length;

    return this.clamp(regimeMatches / matches.length);
  }

  // =========================================================================
  // Stage 3 — Timeframe compatibility
  // =========================================================================

  private calculateTimeframeCompatibility(
    matches: readonly HistoricalMatch[],
    currentTimeframe: string,
  ): number {
    if (matches.length === 0) return 0;

    const tfMatches = matches.filter(
      (m) => m.timeframe === currentTimeframe,
    ).length;

    return this.clamp(tfMatches / matches.length);
  }

  // =========================================================================
  // Stage 4 — Weighted historical outcome
  // =========================================================================

  private calculateHistoricalOutcome(
    matches: readonly HistoricalMatch[],
    currentDirection: DecisionDirection,
    currentRegime: string,
    currentTimeframe: string,
  ): {
    agreement: number;
    bullishWeight: number;
    bearishWeight: number;
    neutralWeight: number;
  } {
    let bullishWeight = 0;
    let bearishWeight = 0;
    let neutralWeight = 0;

    for (const match of matches) {
      const weight = this.matchWeight(
        match,
        currentRegime,
        currentTimeframe,
      );

      switch (match.outcomeDirection) {
        case 'BULLISH':
          bullishWeight += weight;
          break;
        case 'BEARISH':
          bearishWeight += weight;
          break;
        case 'NEUTRAL':
        case 'UNKNOWN':
          neutralWeight += weight;
          break;
      }
    }

    const total = bullishWeight + bearishWeight + neutralWeight;
    if (total === 0) {
      return {
        agreement: 0.5,
        bullishWeight: 0,
        bearishWeight: 0,
        neutralWeight: 0,
      };
    }

    let agreement: number;
    switch (currentDirection) {
      case 'BULLISH':
        agreement = bullishWeight / total;
        break;
      case 'BEARISH':
        agreement = bearishWeight / total;
        break;
      default:
        agreement = 0.5;
    }

    return { agreement, bullishWeight, bearishWeight, neutralWeight };
  }

  private matchWeight(
    match: HistoricalMatch,
    currentRegime: string,
    currentTimeframe: string,
  ): number {
    const similarity = this.clamp(match.similarity);
    const quality = this.clamp(match.dataQuality);
    const strength = this.clamp(match.outcomeStrength);

    const regimeFactor =
      match.regime === currentRegime
        ? REGIME_MATCH_WEIGHT
        : REGIME_MISMATCH_WEIGHT;

    const timeframeFactor =
      match.timeframe === currentTimeframe
        ? TIMEFRAME_MATCH_WEIGHT
        : TIMEFRAME_MISMATCH_WEIGHT;

    return similarity * quality * strength * regimeFactor * timeframeFactor;
  }

  // =========================================================================
  // Stage 6 — Outcome consistency
  // =========================================================================

  private calculateOutcomeConsistency(
    bullish: number,
    bearish: number,
    neutral: number,
  ): number {
    const total = bullish + bearish + neutral;
    if (total === 0) return 0;

    const dominant = Math.max(bullish, bearish, neutral);
    return this.clamp(dominant / total);
  }

  // =========================================================================
  // Stage 7 — Reliability
  // =========================================================================

  private calculateReliability(
    qualified: readonly HistoricalMatch[],
    regimeCompat: number,
    timeframeCompat: number,
    consistency: number,
  ): number {
    if (qualified.length === 0) return 0;

    const avgSimilarity =
      qualified.reduce((s, m) => s + this.clamp(m.similarity), 0) /
      qualified.length;

    const avgQuality =
      qualified.reduce((s, m) => s + this.clamp(m.dataQuality), 0) /
      qualified.length;

    return this.clamp(
      avgSimilarity * 0.30 +
        avgQuality * 0.20 +
        regimeCompat * 0.20 +
        timeframeCompat * 0.10 +
        consistency * 0.20,
    );
  }

  // =========================================================================
  // Stage 8 — Calibration influence (sample-size limited)
  // =========================================================================

  private calculateInfluence(
    qualifiedCount: number,
    reliability: number,
    regimeCompat: number,
  ): number {
    // Sample-size ramp: 1 match → very weak, 5+ → meaningful, 20+ → full
    const sampleFactor = this.clamp(
      Math.min(qualifiedCount, 20) / 20,
    );

    // Below minimum sample → minimal influence regardless of quality
    const sampleGate =
      qualifiedCount < MIN_MEANINGFUL_SAMPLE ? 0.3 : 1.0;

    const rawInfluence =
      sampleFactor * reliability * regimeCompat * sampleGate;

    return this.clamp(
      Math.min(rawInfluence, MAX_CALIBRATION_INFLUENCE),
    );
  }

  // =========================================================================
  // Factors
  // =========================================================================

  private collectFactors(
    input: HistoricalCalibrationInput,
    qualifiedCount: number,
    regimeCompat: number,
    timeframeCompat: number,
    agrees: boolean,
    consistency: number,
  ): string[] {
    const factors: string[] = [];

    if (qualifiedCount === 0) {
      factors.push('No qualified historical matches');
      return factors;
    }

    factors.push(
      `${qualifiedCount} qualified historical match(es) from ${input.historicalMatches.length} total`,
    );

    if (qualifiedCount < MIN_MEANINGFUL_SAMPLE) {
      factors.push('Insufficient sample size for strong calibration');
    }

    if (regimeCompat < 0.5) {
      factors.push('Most historical matches from different regime');
    }

    if (timeframeCompat < 0.5) {
      factors.push('Most historical matches from different timeframe');
    }

    if (agrees) {
      factors.push('Historical outcomes agree with current direction');
    } else {
      factors.push(
        'Historical outcomes conflict with current direction',
      );
    }

    if (consistency >= 0.75) {
      factors.push('Historical outcomes are highly consistent');
    } else if (consistency < 0.5) {
      factors.push('Historical outcomes are mixed');
    }

    return factors;
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(
    input: HistoricalCalibrationInput,
  ): HistoricalCalibrationResult {
    return Object.freeze({
      sampleSize: input.historicalMatches.length,
      qualifiedSampleSize: 0,
      historicalAgreement: 0.5,
      outcomeConsistency: 0,
      historicalReliability: 0,
      regimeCompatibility: 0,
      timeframeCompatibility: 0,
      calibrationInfluence: 0,
      agreesWithCurrent: false,
      factors: Object.freeze([
        'No qualified historical matches',
      ]),
    });
  }

  // =========================================================================
  // Utility
  // =========================================================================

  private clamp(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
  }
}
