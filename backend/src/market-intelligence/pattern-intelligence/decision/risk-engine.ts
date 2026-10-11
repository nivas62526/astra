import {
  DecisionRisk,
  DecisionUncertainty,
  RiskLevel,
  UncertaintyLevel,
} from './decision-model.types';
import {
  RiskBreakdown,
  RiskContext,
  RiskUncertaintyEngineInput,
  RiskUncertaintyEngineResult,
  UncertaintyBreakdown,
} from './risk-engine.types';

// ---------------------------------------------------------------------------
// Risk dimension weights — how much each dimension contributes to the
// aggregate risk score.  Market risk is heaviest because it represents
// immediate danger; data risk and model risk are meaningful but slightly
// lower; event risk is binary and impactful.
// ---------------------------------------------------------------------------

const RISK_WEIGHTS = Object.freeze({
  market: 0.35,
  data: 0.25,
  model: 0.25,
  event: 0.15,
});

// ---------------------------------------------------------------------------
// Uncertainty dimension weights.  Evidence and scenario uncertainty are
// heaviest because they directly affect decision reliability.
// ---------------------------------------------------------------------------

const UNCERTAINTY_WEIGHTS = Object.freeze({
  evidence: 0.25,
  data: 0.15,
  historical: 0.15,
  regime: 0.15,
  scenario: 0.20,
  model: 0.10,
});

// ---------------------------------------------------------------------------
// Individual factor contributions — how much a single boolean flag
// pushes its parent dimension.  Designed so that multiple simultaneous
// factors compound meaningfully but never exceed 1 after clamping.
// ---------------------------------------------------------------------------

const MARKET_FACTOR_WEIGHTS = Object.freeze({
  highVolatility: 0.50,
  lowLiquidity: 0.40,
  regimeTransition: 0.45,
});

const DATA_FACTOR_WEIGHTS = Object.freeze({
  staleData: 0.45,
  missingFeatures: 0.40,
  insufficientHistory: 0.45,
});

// ---------------------------------------------------------------------------
// Level thresholds — shared for both risk and uncertainty
// ---------------------------------------------------------------------------

const LEVEL_THRESHOLDS = Object.freeze({
  low: 0.25,
  moderate: 0.50,
  high: 0.75,
});

// ---------------------------------------------------------------------------
// Risk + Uncertainty Engine
// ---------------------------------------------------------------------------

export class RiskUncertaintyEngine {
  /**
   * Calculate multi-dimensional risk and uncertainty from evidence,
   * fusion, confidence, scenarios, and external market context.
   *
   * Pipeline:
   *   1. Calculate risk breakdown (market / data / model / event)
   *   2. Aggregate risk score
   *   3. Determine risk level + factors
   *   4. Calculate uncertainty breakdown (evidence / data / historical / regime / scenario / model)
   *   5. Aggregate uncertainty score
   *   6. Determine uncertainty level + factors
   *   7. Compose final result
   */
  evaluate(
    input: RiskUncertaintyEngineInput,
  ): RiskUncertaintyEngineResult {
    // -------------------------------------------------------------------
    // 1–3: Risk
    // -------------------------------------------------------------------
    const riskBreakdown = this.calculateRiskBreakdown(input);
    const riskScore = this.aggregateRisk(riskBreakdown);
    const riskLevel = this.scoreToRiskLevel(riskScore);
    const riskFactors = this.collectRiskFactors(
      input.riskContext,
      riskBreakdown,
    );

    const risk: DecisionRisk = Object.freeze({
      level: riskLevel,
      score: riskScore,
      factors: Object.freeze(riskFactors),

      highVolatility: input.riskContext.highVolatility,
      lowLiquidity: input.riskContext.lowLiquidity,
      conflictingSignals: input.riskContext.conflictingSignals,
      insufficientHistory: input.riskContext.insufficientHistory,
      staleData: input.riskContext.staleData,
      missingFeatures: input.riskContext.missingFeatures,
      regimeTransition: input.riskContext.regimeTransition,
      eventRisk: input.riskContext.eventRisk,
    });

    // -------------------------------------------------------------------
    // 4–6: Uncertainty
    // -------------------------------------------------------------------
    const uncertaintyBreakdown =
      this.calculateUncertaintyBreakdown(input);
    const uncertaintyScore = this.aggregateUncertainty(
      uncertaintyBreakdown,
    );
    const uncertaintyLevel =
      this.scoreToUncertaintyLevel(uncertaintyScore);
    const uncertaintyFactors =
      this.collectUncertaintyFactors(uncertaintyBreakdown);

    const uncertainty: DecisionUncertainty = Object.freeze({
      level: uncertaintyLevel,
      score: uncertaintyScore,
      factors: Object.freeze(uncertaintyFactors),
    });

    // -------------------------------------------------------------------
    // 7: Compose
    // -------------------------------------------------------------------
    return Object.freeze({
      risk,
      uncertainty,
      riskBreakdown: Object.freeze(riskBreakdown),
      uncertaintyBreakdown: Object.freeze(uncertaintyBreakdown),
    });
  }

  // =========================================================================
  // RISK — Breakdown
  // =========================================================================

  private calculateRiskBreakdown(
    input: RiskUncertaintyEngineInput,
  ): RiskBreakdown {
    return {
      marketRisk: this.calculateMarketRisk(input),
      dataRisk: this.calculateDataRisk(input),
      modelRisk: this.calculateModelRisk(input),
      eventRisk: this.calculateEventRisk(input),
    };
  }

  /**
   * Market risk — driven by volatility, liquidity, and regime stability.
   */
  private calculateMarketRisk(
    input: RiskUncertaintyEngineInput,
  ): number {
    let score = 0;

    if (input.riskContext.highVolatility) {
      score += MARKET_FACTOR_WEIGHTS.highVolatility;
    }

    if (input.riskContext.lowLiquidity) {
      score += MARKET_FACTOR_WEIGHTS.lowLiquidity;
    }

    if (input.riskContext.regimeTransition) {
      score += MARKET_FACTOR_WEIGHTS.regimeTransition;
    }

    return this.clamp(score);
  }

  /**
   * Data risk — driven by data freshness, completeness, and history.
   */
  private calculateDataRisk(
    input: RiskUncertaintyEngineInput,
  ): number {
    let score = 0;

    if (input.riskContext.staleData) {
      score += DATA_FACTOR_WEIGHTS.staleData;
    }

    if (input.riskContext.missingFeatures) {
      score += DATA_FACTOR_WEIGHTS.missingFeatures;
    }

    if (input.riskContext.insufficientHistory) {
      score += DATA_FACTOR_WEIGHTS.insufficientHistory;
    }

    return this.clamp(score);
  }

  /**
   * Model risk — driven by conflicting evidence and weak confidence.
   *
   * Uses actual contradiction severity from 006E-D and evidence quality
   * from 006E-E, not just a boolean flag.
   */
  private calculateModelRisk(
    input: RiskUncertaintyEngineInput,
  ): number {
    let score = 0;

    // Contradiction-derived model risk
    if (input.contradictions.length > 0) {
      const maxSeverity = input.contradictions.reduce(
        (max, c) => Math.max(max, this.clamp(c.severity)),
        0,
      );
      score += maxSeverity * 0.6;
    }

    // Weak evidence quality contributes to model risk
    const evidenceQuality = this.clamp(
      input.confidence.evidenceQuality,
    );
    if (evidenceQuality < 0.5) {
      score += (1 - evidenceQuality) * 0.4;
    }

    return this.clamp(score);
  }

  /**
   * Event risk — binary flag, but with a meaningful impact.
   */
  private calculateEventRisk(
    input: RiskUncertaintyEngineInput,
  ): number {
    return input.riskContext.eventRisk ? 0.70 : 0;
  }

  // =========================================================================
  // RISK — Aggregation
  // =========================================================================

  private aggregateRisk(breakdown: RiskBreakdown): number {
    const weighted =
      breakdown.marketRisk * RISK_WEIGHTS.market +
      breakdown.dataRisk * RISK_WEIGHTS.data +
      breakdown.modelRisk * RISK_WEIGHTS.model +
      breakdown.eventRisk * RISK_WEIGHTS.event;

    return this.clamp(weighted);
  }

  // =========================================================================
  // UNCERTAINTY — Breakdown
  // =========================================================================

  private calculateUncertaintyBreakdown(
    input: RiskUncertaintyEngineInput,
  ): UncertaintyBreakdown {
    return {
      evidenceUncertainty:
        this.calculateEvidenceUncertainty(input),
      dataUncertainty:
        this.calculateDataUncertainty(input),
      historicalUncertainty:
        this.calculateHistoricalUncertainty(input),
      regimeUncertainty:
        this.calculateRegimeUncertainty(input),
      scenarioUncertainty:
        this.calculateScenarioUncertainty(input),
      modelUncertainty:
        this.calculateModelUncertainty(input),
    };
  }

  /**
   * Evidence uncertainty — how well does our evidence cover the decision?
   * Low evidence count, weak quality, or low directional strength
   * all increase evidence uncertainty.
   */
  private calculateEvidenceUncertainty(
    input: RiskUncertaintyEngineInput,
  ): number {
    if (input.evidence.length === 0) {
      return 1;
    }

    // Average data quality across all evidence
    const avgQuality =
      input.evidence.reduce(
        (sum, e) => sum + this.clamp(e.dataQuality),
        0,
      ) / input.evidence.length;

    // Weak directional strength → more uncertain about our conclusion
    const directionalClarity = this.clamp(
      input.fusion.directionalStrength,
    );

    // Evidence count factor — more evidence reduces uncertainty,
    // but with diminishing returns.  Floor at 1 signal = high
    // uncertainty; 5+ signals = minimal contribution from count.
    const countFactor = this.clamp(
      1 - Math.min(input.evidence.length, 5) / 5,
    );

    const uncertainty =
      (1 - avgQuality) * 0.35 +
      (1 - directionalClarity) * 0.40 +
      countFactor * 0.25;

    return this.clamp(uncertainty);
  }

  /**
   * Data uncertainty — driven by staleness and missing features.
   */
  private calculateDataUncertainty(
    input: RiskUncertaintyEngineInput,
  ): number {
    let score = 0;

    if (input.riskContext.staleData) {
      score += 0.55;
    }

    if (input.riskContext.missingFeatures) {
      score += 0.50;
    }

    return this.clamp(score);
  }

  /**
   * Historical uncertainty — lack of historical context.
   */
  private calculateHistoricalUncertainty(
    input: RiskUncertaintyEngineInput,
  ): number {
    return input.riskContext.insufficientHistory ? 0.70 : 0.10;
  }

  /**
   * Regime uncertainty — unstable market regime.
   */
  private calculateRegimeUncertainty(
    input: RiskUncertaintyEngineInput,
  ): number {
    return input.riskContext.regimeTransition ? 0.75 : 0.05;
  }

  /**
   * Scenario uncertainty — how contested are the generated scenarios?
   * If the scenario competition is contested (no dominant scenario),
   * uncertainty about the outcome increases.
   */
  private calculateScenarioUncertainty(
    input: RiskUncertaintyEngineInput,
  ): number {
    const competition = input.scenarios.competition;

    if (competition.candidateCount === 0) {
      return 1;
    }

    // Contested competition → high scenario uncertainty
    if (competition.isContested) {
      return this.clamp(1 - competition.dominance);
    }

    // Strong dominance → low scenario uncertainty
    return this.clamp(
      (1 - competition.dominance) * 0.6,
    );
  }

  /**
   * Model uncertainty — how much should we trust the model's own
   * calculations?  Driven by confidence penalty and contradiction.
   */
  private calculateModelUncertainty(
    input: RiskUncertaintyEngineInput,
  ): number {
    // Low confidence → high model uncertainty
    const confidenceGap =
      1 - this.clamp(input.confidence.confidence);

    // Conflict penalty from contradictions
    const conflictPenalty =
      1 - this.clamp(input.confidence.conflictPenalty);

    return this.clamp(
      confidenceGap * 0.6 + conflictPenalty * 0.4,
    );
  }

  // =========================================================================
  // UNCERTAINTY — Aggregation
  // =========================================================================

  private aggregateUncertainty(
    breakdown: UncertaintyBreakdown,
  ): number {
    const weighted =
      breakdown.evidenceUncertainty *
        UNCERTAINTY_WEIGHTS.evidence +
      breakdown.dataUncertainty *
        UNCERTAINTY_WEIGHTS.data +
      breakdown.historicalUncertainty *
        UNCERTAINTY_WEIGHTS.historical +
      breakdown.regimeUncertainty *
        UNCERTAINTY_WEIGHTS.regime +
      breakdown.scenarioUncertainty *
        UNCERTAINTY_WEIGHTS.scenario +
      breakdown.modelUncertainty *
        UNCERTAINTY_WEIGHTS.model;

    return this.clamp(weighted);
  }

  // =========================================================================
  // Level resolution
  // =========================================================================

  private scoreToRiskLevel(score: number): RiskLevel {
    const s = this.clamp(score);
    if (s >= LEVEL_THRESHOLDS.high) return 'EXTREME';
    if (s >= LEVEL_THRESHOLDS.moderate) return 'HIGH';
    if (s >= LEVEL_THRESHOLDS.low) return 'MODERATE';
    return 'LOW';
  }

  private scoreToUncertaintyLevel(
    score: number,
  ): UncertaintyLevel {
    const s = this.clamp(score);
    if (s >= LEVEL_THRESHOLDS.high) return 'EXTREME';
    if (s >= LEVEL_THRESHOLDS.moderate) return 'HIGH';
    if (s >= LEVEL_THRESHOLDS.low) return 'MODERATE';
    return 'LOW';
  }

  // =========================================================================
  // Factor collection — human-readable explanations
  // =========================================================================

  private collectRiskFactors(
    context: RiskContext,
    breakdown: RiskBreakdown,
  ): string[] {
    const factors: string[] = [];

    if (context.highVolatility) {
      factors.push('High market volatility');
    }
    if (context.lowLiquidity) {
      factors.push('Low market liquidity');
    }
    if (context.regimeTransition) {
      factors.push('Market regime transition');
    }
    if (context.staleData) {
      factors.push('Stale data');
    }
    if (context.missingFeatures) {
      factors.push('Missing features');
    }
    if (context.insufficientHistory) {
      factors.push('Insufficient historical data');
    }
    if (context.conflictingSignals) {
      factors.push('Conflicting signals');
    }
    if (context.eventRisk) {
      factors.push('External event risk');
    }

    // Add dimensional summaries when relevant
    if (breakdown.marketRisk >= LEVEL_THRESHOLDS.moderate) {
      factors.push(
        `Elevated market risk (${(breakdown.marketRisk * 100).toFixed(0)}%)`,
      );
    }
    if (breakdown.dataRisk >= LEVEL_THRESHOLDS.moderate) {
      factors.push(
        `Elevated data risk (${(breakdown.dataRisk * 100).toFixed(0)}%)`,
      );
    }
    if (breakdown.modelRisk >= LEVEL_THRESHOLDS.moderate) {
      factors.push(
        `Elevated model risk (${(breakdown.modelRisk * 100).toFixed(0)}%)`,
      );
    }

    return factors;
  }

  private collectUncertaintyFactors(
    breakdown: UncertaintyBreakdown,
  ): string[] {
    const factors: string[] = [];

    if (breakdown.evidenceUncertainty >= LEVEL_THRESHOLDS.moderate) {
      factors.push('Evidence coverage uncertainty');
    }
    if (breakdown.dataUncertainty >= LEVEL_THRESHOLDS.moderate) {
      factors.push('Data quality uncertainty');
    }
    if (breakdown.historicalUncertainty >= LEVEL_THRESHOLDS.moderate) {
      factors.push('Insufficient historical context');
    }
    if (breakdown.regimeUncertainty >= LEVEL_THRESHOLDS.moderate) {
      factors.push('Regime instability');
    }
    if (breakdown.scenarioUncertainty >= LEVEL_THRESHOLDS.moderate) {
      factors.push('Contested scenario outcomes');
    }
    if (breakdown.modelUncertainty >= LEVEL_THRESHOLDS.moderate) {
      factors.push('Model assessment uncertainty');
    }

    return factors;
  }

  // =========================================================================
  // Utility
  // =========================================================================

  private clamp(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
  }
}
