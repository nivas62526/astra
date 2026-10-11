import {
  DecisionDirection,
  DecisionScenario,
  EvidenceSignal,
} from './decision-model.types';
import {
  ScenarioArchetype,
  ScenarioCandidate,
  ScenarioCompetition,
  ScenarioEngineInput,
  ScenarioEngineResult,
  ScoredScenario,
} from './scenario-engine.types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Minimum evidence weight to consider a direction viable for scenario generation. */
const MIN_DIRECTIONAL_WEIGHT = 0.05;

/** Minimum raw score for a candidate to survive filtering. */
const MIN_CANDIDATE_SCORE = 0.01;

/** Dominance threshold — below this, the competition is "contested". */
const DOMINANCE_THRESHOLD = 0.50;

// ---------------------------------------------------------------------------
// Archetype definitions — trigger / confirmation / target / invalidation
// templates driven by evidence context.
// ---------------------------------------------------------------------------

interface ArchetypeTemplate {
  readonly archetype: ScenarioArchetype;
  readonly direction: DecisionDirection;
  readonly trigger: string;
  readonly confirmation: string;
  readonly targetZone: string | null;
  readonly invalidation: string | null;
}

const ARCHETYPE_TEMPLATES: readonly ArchetypeTemplate[] = Object.freeze([
  {
    archetype: 'BULLISH_CONTINUATION',
    direction: 'BULLISH',
    trigger: 'Continuation of bullish momentum above key support',
    confirmation: 'Price sustains above support with expanding participation and higher-timeframe agreement',
    targetZone: 'Next resistance zone',
    invalidation: 'Price closes below key support level',
  },
  {
    archetype: 'BULLISH_BREAKOUT',
    direction: 'BULLISH',
    trigger: 'Price breaks above resistance level',
    confirmation: 'Price holds above breakout zone with volume expansion and multi-timeframe confirmation',
    targetZone: 'Projected move from breakout level',
    invalidation: 'Price closes back below breakout zone',
  },
  {
    archetype: 'BEARISH_REJECTION',
    direction: 'BEARISH',
    trigger: 'Price rejected at resistance',
    confirmation: 'Lower highs form below resistance with increasing bearish evidence across timeframes',
    targetZone: 'Next support zone',
    invalidation: 'Price breaks and holds above resistance',
  },
  {
    archetype: 'BEARISH_BREAKDOWN',
    direction: 'BEARISH',
    trigger: 'Price breaks below support level',
    confirmation: 'Price sustains below breakdown zone with volume expansion and structure deterioration',
    targetZone: 'Projected move from breakdown level',
    invalidation: 'Price reclaims support and holds above',
  },
  {
    archetype: 'NEUTRAL_CONSOLIDATION',
    direction: 'NEUTRAL',
    trigger: 'Price oscillates within established range',
    confirmation: 'Support and resistance levels hold with declining directional momentum',
    targetZone: null,
    invalidation: 'Decisive breakout or breakdown from the range',
  },
]);

interface EvidenceDistribution {
  readonly bullishWeight: number;
  readonly bearishWeight: number;
  readonly neutralWeight: number;
  readonly unknownCount: number;
  readonly bullishIds: readonly string[];
  readonly bearishIds: readonly string[];
  readonly neutralIds: readonly string[];
  readonly totalEvidence: number;
}

// ---------------------------------------------------------------------------
// Scenario Engine
// ---------------------------------------------------------------------------

export class ScenarioEngine {
  /**
   * Construct, score, and rank decision scenarios from fused evidence.
   *
   * Pipeline:
   *   1. Evidence analysis — categorise by direction
   *   2. Candidate generation — evidence-driven, not brute-force
   *   3. Candidate scoring — evidence weight × quality × relevance
   *   4. Candidate filtering — discard trivial candidates
   *   5. Likelihood normalization — relative plausibility (sums to 1)
   *   6. Ranking & competition metadata
   *   7. Contract mapping → DecisionScenario[]
   */
  evaluate(input: ScenarioEngineInput): ScenarioEngineResult {
    // -----------------------------------------------------------------------
    // 1. Analyse evidence distribution
    // -----------------------------------------------------------------------
    const distribution = this.analyseEvidence(input.evidence);

    // -----------------------------------------------------------------------
    // 2. Generate candidates driven by the evidence
    // -----------------------------------------------------------------------
    const candidates = this.generateCandidates(
      distribution,
      input,
    );

    // -----------------------------------------------------------------------
    // 3. Score each candidate
    // -----------------------------------------------------------------------
    const scored = this.scoreCandidates(candidates, input);

    // -----------------------------------------------------------------------
    // 4. Filter insignificant candidates
    // -----------------------------------------------------------------------
    const viable = scored.filter(
      (s) => s.candidate.rawScore >= MIN_CANDIDATE_SCORE,
    );

    // -----------------------------------------------------------------------
    // 5. Normalize likelihoods
    // -----------------------------------------------------------------------
    const normalized = this.normalizeLikelihoods(viable);

    // -----------------------------------------------------------------------
    // 6. Rank
    // -----------------------------------------------------------------------
    const ranked = this.rank(normalized);

    // -----------------------------------------------------------------------
    // 7. Build competition metadata
    // -----------------------------------------------------------------------
    const competition = this.buildCompetition(ranked, input);

    // -----------------------------------------------------------------------
    // 8. Map to public DecisionScenario contract
    // -----------------------------------------------------------------------
    const scenarios = this.toContractScenarios(ranked);

    return Object.freeze({
      scenarios: Object.freeze(scenarios),
      competition: Object.freeze(competition),
    });
  }

  // =========================================================================
  // Stage 1 — Evidence analysis
  // =========================================================================

  private analyseEvidence(
    evidence: readonly EvidenceSignal[],
  ): EvidenceDistribution {
    let bullishWeight = 0;
    let bearishWeight = 0;
    let neutralWeight = 0;
    let unknownCount = 0;

    const bullishIds: string[] = [];
    const bearishIds: string[] = [];
    const neutralIds: string[] = [];

    for (const signal of evidence) {
      const weight = this.effectiveWeight(signal);

      switch (signal.direction) {
        case 'BULLISH':
          bullishWeight += weight;
          bullishIds.push(signal.id);
          break;
        case 'BEARISH':
          bearishWeight += weight;
          bearishIds.push(signal.id);
          break;
        case 'NEUTRAL':
          neutralWeight += weight;
          neutralIds.push(signal.id);
          break;
        case 'UNKNOWN':
          unknownCount++;
          break;
      }
    }

    return {
      bullishWeight,
      bearishWeight,
      neutralWeight,
      unknownCount,
      bullishIds,
      bearishIds,
      neutralIds,
      totalEvidence: evidence.length,
    };
  }

  // =========================================================================
  // Stage 2 — Candidate generation (evidence-driven, not brute-force)
  // =========================================================================

  private generateCandidates(
    distribution: EvidenceDistribution,
    input: ScenarioEngineInput,
  ): ScenarioCandidate[] {
    const candidates: ScenarioCandidate[] = [];

    const hasBullish = distribution.bullishWeight >= MIN_DIRECTIONAL_WEIGHT;
    const hasBearish = distribution.bearishWeight >= MIN_DIRECTIONAL_WEIGHT;
    const hasNeutral = distribution.neutralWeight >= MIN_DIRECTIONAL_WEIGHT;
    const hasConflict = input.contradictions.length > 0;

    // Bullish scenarios — only if evidence supports them
    if (hasBullish) {
      candidates.push(
        this.instantiate(
          'BULLISH_CONTINUATION',
          distribution,
          input,
        ),
      );

      // Breakout gets generated only with strong enough bullish weight
      if (distribution.bullishWeight > distribution.bearishWeight) {
        candidates.push(
          this.instantiate(
            'BULLISH_BREAKOUT',
            distribution,
            input,
          ),
        );
      }
    }

    // Bearish scenarios — only if evidence supports them
    if (hasBearish) {
      candidates.push(
        this.instantiate(
          'BEARISH_BREAKDOWN',
          distribution,
          input,
        ),
      );

      // Rejection gets generated when bearish evidence exists alongside resistance
      if (distribution.bearishWeight > distribution.bullishWeight) {
        candidates.push(
          this.instantiate(
            'BEARISH_REJECTION',
            distribution,
            input,
          ),
        );
      }
    }

    // Neutral scenario — when conflict exists, or neutral evidence dominates
    if (hasNeutral || hasConflict || (hasBullish && hasBearish)) {
      candidates.push(
        this.instantiate(
          'NEUTRAL_CONSOLIDATION',
          distribution,
          input,
        ),
      );
    }

    // Counter-scenarios: if the dominant direction is bullish, a bearish
    // rejection is still a plausible counter. And vice versa. But only
    // if some opposing evidence exists.
    if (hasBullish && hasBearish) {
      // Ensure both rejection and breakout counter-scenarios exist.
      const archetypes = candidates.map((c) => c.archetype);

      if (!archetypes.includes('BEARISH_REJECTION')) {
        candidates.push(
          this.instantiate(
            'BEARISH_REJECTION',
            distribution,
            input,
          ),
        );
      }

      if (!archetypes.includes('BULLISH_BREAKOUT')) {
        candidates.push(
          this.instantiate(
            'BULLISH_BREAKOUT',
            distribution,
            input,
          ),
        );
      }
    }

    // Edge: no directional or neutral evidence at all → empty
    // This is intentional — no evidence means no scenario.

    return candidates;
  }

  private instantiate(
    archetype: ScenarioArchetype,
    distribution: EvidenceDistribution,
    input: ScenarioEngineInput,
  ): ScenarioCandidate {
    const template = ARCHETYPE_TEMPLATES.find(
      (t) => t.archetype === archetype,
    )!;

    const supporting =
      template.direction === 'BULLISH'
        ? distribution.bullishIds
        : template.direction === 'BEARISH'
          ? distribution.bearishIds
          : distribution.neutralIds;

    const conflicting =
      template.direction === 'BULLISH'
        ? distribution.bearishIds
        : template.direction === 'BEARISH'
          ? distribution.bullishIds
          : [];

    const rawScore = this.calculateRawScore(
      archetype,
      distribution,
      input,
    );

    return {
      archetype,
      direction: template.direction,
      rawScore,
      trigger: template.trigger,
      confirmation: template.confirmation,
      targetZone: template.targetZone,
      invalidation: template.invalidation,
      supportingEvidenceIds: Object.freeze([...supporting]),
      conflictingEvidenceIds: Object.freeze([...conflicting]),
    };
  }

  // =========================================================================
  // Stage 3 — Candidate scoring
  // =========================================================================

  /**
   * Calculate raw plausibility score for a candidate.
   *
   * This is intentionally SEPARATE from confidence:
   *   - Confidence = how trustworthy is our evidence assessment?
   *   - Raw score  = how plausible is this specific scenario given the evidence?
   */
  private calculateRawScore(
    archetype: ScenarioArchetype,
    distribution: EvidenceDistribution,
    input: ScenarioEngineInput,
  ): number {
    const totalDirectional =
      distribution.bullishWeight + distribution.bearishWeight;

    // If no directional evidence, only neutral/consolidation can score
    if (totalDirectional === 0) {
      if (archetype === 'NEUTRAL_CONSOLIDATION') {
        return distribution.neutralWeight > 0
          ? this.clamp(distribution.neutralWeight)
          : 0;
      }
      return 0;
    }

    const totalWeight =
      totalDirectional + distribution.neutralWeight;

    switch (archetype) {
      case 'BULLISH_CONTINUATION': {
        // Proportional to bullish dominance, penalised by opposing evidence
        const base = distribution.bullishWeight / totalWeight;
        const oppositionPenalty =
          1 - 0.3 * (distribution.bearishWeight / totalWeight);
        return this.clamp(base * oppositionPenalty);
      }

      case 'BULLISH_BREAKOUT': {
        // Requires stronger bullish dominance than continuation
        const dominance = distribution.bullishWeight / totalWeight;
        const strengthBonus =
          input.fusion.directionalStrength > 0.5 ? 1.1 : 0.9;
        const oppositionPenalty =
          1 - 0.4 * (distribution.bearishWeight / totalWeight);
        return this.clamp(
          dominance * strengthBonus * oppositionPenalty * 0.9,
        );
      }

      case 'BEARISH_REJECTION': {
        const base = distribution.bearishWeight / totalWeight;
        const oppositionPenalty =
          1 - 0.3 * (distribution.bullishWeight / totalWeight);
        return this.clamp(base * oppositionPenalty);
      }

      case 'BEARISH_BREAKDOWN': {
        const dominance = distribution.bearishWeight / totalWeight;
        const strengthBonus =
          input.fusion.directionalStrength > 0.5 ? 1.1 : 0.9;
        const oppositionPenalty =
          1 - 0.4 * (distribution.bullishWeight / totalWeight);
        return this.clamp(
          dominance * strengthBonus * oppositionPenalty * 0.9,
        );
      }

      case 'NEUTRAL_CONSOLIDATION': {
        // Neutral grows when conflict is high or neutral evidence is strong
        const neutralProportion = distribution.neutralWeight / totalWeight;
        const conflictBoost = this.maxConflictSeverity(input) * 0.5;
        // When bullish and bearish are balanced, consolidation is plausible
        const balanceFactor =
          totalDirectional === 0
            ? 0
            : 1 -
              Math.abs(
                distribution.bullishWeight - distribution.bearishWeight,
              ) /
                totalDirectional;
        return this.clamp(
          neutralProportion + conflictBoost * 0.3 + balanceFactor * 0.25,
        );
      }

      default:
        return 0;
    }
  }

  private scoreCandidates(
    candidates: ScenarioCandidate[],
    _input: ScenarioEngineInput,
  ): ScoredScenario[] {
    // At this stage rawScore is already set.
    // We convert to ScoredScenario with placeholder likelihood (set in step 5).
    return candidates.map((candidate) => ({
      candidate,
      likelihood: 0,
      rank: 0,
    }));
  }

  // =========================================================================
  // Stage 5 — Likelihood normalization
  // =========================================================================

  /**
   * Normalize raw scores so all likelihoods sum to 1.
   * This is intentionally independent of confidence.
   */
  private normalizeLikelihoods(
    scored: ScoredScenario[],
  ): ScoredScenario[] {
    if (scored.length === 0) {
      return [];
    }

    const totalRaw = scored.reduce(
      (sum, s) => sum + s.candidate.rawScore,
      0,
    );

    if (totalRaw === 0) {
      // Uniform distribution — all equally implausible
      const uniform = this.clamp(1 / scored.length);
      return scored.map((s) => ({
        ...s,
        likelihood: uniform,
      }));
    }

    return scored.map((s) => ({
      ...s,
      likelihood: this.clamp(s.candidate.rawScore / totalRaw),
    }));
  }

  // =========================================================================
  // Stage 6 — Ranking
  // =========================================================================

  private rank(scored: ScoredScenario[]): ScoredScenario[] {
    const sorted = [...scored].sort(
      (a, b) => b.likelihood - a.likelihood,
    );

    return sorted.map((s, index) => ({
      ...s,
      rank: index + 1,
    }));
  }

  // =========================================================================
  // Stage 7 — Competition metadata
  // =========================================================================

  private buildCompetition(
    ranked: ScoredScenario[],
    input: ScenarioEngineInput,
  ): ScenarioCompetition {
    if (ranked.length === 0) {
      return Object.freeze({
        candidateCount: 0,
        primaryDirection: input.fusion.direction,
        dominance: 0,
        isContested: true,
        ranked: Object.freeze([]),
      });
    }

    const primary = ranked[0];
    const dominance = primary.likelihood;

    return Object.freeze({
      candidateCount: ranked.length,
      primaryDirection: primary.candidate.direction,
      dominance,
      isContested: dominance < DOMINANCE_THRESHOLD,
      ranked: Object.freeze(
        ranked.map((s) => Object.freeze(s)),
      ),
    });
  }

  // =========================================================================
  // Stage 8 — Contract mapping
  // =========================================================================

  /**
   * Map internal ScoredScenario → public DecisionScenario.
   * IDs are deterministic: `scenario-<archetype-lowercase>`.
   */
  private toContractScenarios(
    ranked: ScoredScenario[],
  ): DecisionScenario[] {
    return ranked.map((s) =>
      Object.freeze({
        id: `scenario-${s.candidate.archetype
          .toLowerCase()
          .replace(/_/g, '-')}`,
        direction: s.candidate.direction,
        likelihood: s.likelihood,
        trigger: s.candidate.trigger,
        confirmation: s.candidate.confirmation,
        targetZone: s.candidate.targetZone,
        invalidation: s.candidate.invalidation,
        supportingEvidenceIds: s.candidate.supportingEvidenceIds,
        conflictingEvidenceIds: s.candidate.conflictingEvidenceIds,
      }),
    );
  }

  // =========================================================================
  // Utilities
  // =========================================================================

  private effectiveWeight(signal: EvidenceSignal): number {
    const w =
      signal.strength *
      signal.confidence *
      signal.reliability *
      signal.dataQuality;
    return this.clamp(w);
  }

  private maxConflictSeverity(
    input: ScenarioEngineInput,
  ): number {
    if (input.contradictions.length === 0) return 0;
    return input.contradictions.reduce(
      (max, c) => Math.max(max, this.clamp(c.severity)),
      0,
    );
  }

  private clamp(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
  }
}
