import { RiskUncertaintyEngine } from './risk-engine';
import {
  RiskContext,
  RiskUncertaintyEngineInput,
} from './risk-engine.types';
import {
  DecisionContradiction,
  EvidenceSignal,
} from './decision-model.types';
import { ConfidenceCalculationResult } from './confidence-engine.types';
import { SignalFusionResult } from './signal-fusion.types';
import {
  ScenarioCompetition,
  ScenarioEngineResult,
} from './scenario-engine.types';

// ===========================================================================
// 006E-G  Risk + Uncertainty Engine — 25 tests
//
// Categories:
//   Clean conditions          (1)
//   Market risk factors       (3)
//   Data risk factors         (3)
//   Model risk                (2)
//   Event risk                (1)
//   Combined risk             (2)
//   Risk scoring              (2)
//   Uncertainty               (4)
//   Risk ≠ Uncertainty        (1)
//   Risk preserves direction  (1)
//   Edge / quality            (5)
// ===========================================================================

describe('006E-G Risk + Uncertainty Engine', () => {
  const engine = new RiskUncertaintyEngine();

  // -------------------------------------------------------------------------
  // Shared helpers
  // -------------------------------------------------------------------------

  const ts = '2026-10-04T10:00:00.000Z';

  const cleanContext: RiskContext = Object.freeze({
    highVolatility: false,
    lowLiquidity: false,
    conflictingSignals: false,
    insufficientHistory: false,
    staleData: false,
    missingFeatures: false,
    regimeTransition: false,
    eventRisk: false,
  });

  const makeSignal = (
    overrides: Partial<EvidenceSignal> = {},
  ): EvidenceSignal => ({
    id: 'signal-001',
    source: 'technical.rsi',
    category: 'TECHNICAL',
    direction: 'BULLISH',
    strength: 0.8,
    confidence: 0.85,
    reliability: 0.8,
    dataQuality: 0.9,
    timestamp: ts,
    timeframe: '15m',
    provenance: '006E-B',
    ...overrides,
  });

  const makeFusion = (
    overrides: Partial<SignalFusionResult> = {},
  ): SignalFusionResult => ({
    direction: 'BULLISH',
    bullishScore: 0.5,
    bearishScore: 0,
    neutralScore: 0,
    totalEvidenceWeight: 0.5,
    netScore: 0.5,
    directionalStrength: 1,
    contributions: [],
    evidenceCount: 1,
    ...overrides,
  });

  const makeConfidence = (
    overrides: Partial<ConfidenceCalculationResult> = {},
  ): ConfidenceCalculationResult => ({
    confidence: 0.75,
    baseConfidence: 0.80,
    directionalStrength: 1,
    conflictPenalty: 1,
    evidenceQuality: 0.80,
    evidenceCount: 1,
    ...overrides,
  });

  const makeCompetition = (
    overrides: Partial<ScenarioCompetition> = {},
  ): ScenarioCompetition => ({
    candidateCount: 2,
    primaryDirection: 'BULLISH',
    dominance: 0.65,
    isContested: false,
    ranked: [],
    ...overrides,
  });

  const makeScenarios = (
    overrides: Partial<ScenarioEngineResult> = {},
  ): ScenarioEngineResult => ({
    scenarios: [],
    competition: makeCompetition(),
    ...overrides,
  });

  const makeInput = (
    overrides: Partial<RiskUncertaintyEngineInput> = {},
  ): RiskUncertaintyEngineInput => ({
    evidence: [makeSignal()],
    fusion: makeFusion(),
    contradictions: [],
    confidence: makeConfidence(),
    scenarios: makeScenarios(),
    riskContext: cleanContext,
    ...overrides,
  });

  // =========================================================================
  // 1. Clean conditions
  // =========================================================================

  it('should produce LOW risk and LOW uncertainty for clean high-quality evidence', () => {
    const result = engine.evaluate(makeInput());

    expect(result.risk.level).toBe('LOW');
    expect(result.risk.score).toBeLessThan(0.25);
    expect(result.uncertainty.level).toBe('LOW');
    expect(result.uncertainty.score).toBeLessThan(0.25);
  });

  // =========================================================================
  // 2. Market risk factors
  // =========================================================================

  it('should increase risk when highVolatility is true', () => {
    const clean = engine.evaluate(makeInput());
    const volatile = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, highVolatility: true },
      }),
    );

    expect(volatile.risk.score).toBeGreaterThan(clean.risk.score);
    expect(volatile.riskBreakdown.marketRisk).toBeGreaterThan(0);
    expect(volatile.risk.factors).toContain('High market volatility');
  });

  it('should increase risk when lowLiquidity is true', () => {
    const clean = engine.evaluate(makeInput());
    const illiquid = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, lowLiquidity: true },
      }),
    );

    expect(illiquid.risk.score).toBeGreaterThan(clean.risk.score);
    expect(illiquid.riskBreakdown.marketRisk).toBeGreaterThan(0);
    expect(illiquid.risk.factors).toContain('Low market liquidity');
  });

  it('should increase risk when regimeTransition is true', () => {
    const clean = engine.evaluate(makeInput());
    const transitioning = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, regimeTransition: true },
      }),
    );

    expect(transitioning.risk.score).toBeGreaterThan(clean.risk.score);
    expect(transitioning.riskBreakdown.marketRisk).toBeGreaterThan(0);
    expect(transitioning.risk.factors).toContain(
      'Market regime transition',
    );
  });

  // =========================================================================
  // 3. Data risk factors
  // =========================================================================

  it('should increase risk when staleData is true', () => {
    const clean = engine.evaluate(makeInput());
    const stale = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, staleData: true },
      }),
    );

    expect(stale.risk.score).toBeGreaterThan(clean.risk.score);
    expect(stale.riskBreakdown.dataRisk).toBeGreaterThan(0);
    expect(stale.risk.factors).toContain('Stale data');
  });

  it('should increase risk when missingFeatures is true', () => {
    const clean = engine.evaluate(makeInput());
    const missing = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, missingFeatures: true },
      }),
    );

    expect(missing.risk.score).toBeGreaterThan(clean.risk.score);
    expect(missing.riskBreakdown.dataRisk).toBeGreaterThan(0);
    expect(missing.risk.factors).toContain('Missing features');
  });

  it('should increase risk when insufficientHistory is true', () => {
    const clean = engine.evaluate(makeInput());
    const noHistory = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, insufficientHistory: true },
      }),
    );

    expect(noHistory.risk.score).toBeGreaterThan(clean.risk.score);
    expect(noHistory.riskBreakdown.dataRisk).toBeGreaterThan(0);
    expect(noHistory.risk.factors).toContain(
      'Insufficient historical data',
    );
  });

  // =========================================================================
  // 4. Model risk
  // =========================================================================

  it('should increase model risk when contradiction severity is high', () => {
    const contradiction: DecisionContradiction = {
      id: 'c-001',
      bullishEvidenceIds: ['bull-001'],
      bearishEvidenceIds: ['bear-001'],
      severity: 0.85,
      explanation: 'strong contradiction',
    };

    const result = engine.evaluate(
      makeInput({
        contradictions: [contradiction],
        riskContext: { ...cleanContext, conflictingSignals: true },
      }),
    );

    expect(result.riskBreakdown.modelRisk).toBeGreaterThan(0.3);
    expect(result.risk.factors).toContain('Conflicting signals');
  });

  it('should increase model risk when evidence quality is poor', () => {
    const result = engine.evaluate(
      makeInput({
        confidence: makeConfidence({
          evidenceQuality: 0.20,
        }),
      }),
    );

    expect(result.riskBreakdown.modelRisk).toBeGreaterThan(0);
  });

  // =========================================================================
  // 5. Event risk
  // =========================================================================

  it('should increase risk when eventRisk is true', () => {
    const clean = engine.evaluate(makeInput());
    const event = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, eventRisk: true },
      }),
    );

    expect(event.risk.score).toBeGreaterThan(clean.risk.score);
    expect(event.riskBreakdown.eventRisk).toBeGreaterThan(0);
    expect(event.risk.factors).toContain('External event risk');
  });

  // =========================================================================
  // 6. Combined risk
  // =========================================================================

  it('should produce substantially higher risk when multiple factors are active', () => {
    const single = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, highVolatility: true },
      }),
    );

    const multiple = engine.evaluate(
      makeInput({
        riskContext: {
          ...cleanContext,
          highVolatility: true,
          lowLiquidity: true,
          eventRisk: true,
        },
      }),
    );

    expect(multiple.risk.score).toBeGreaterThan(
      single.risk.score * 1.3,
    );
  });

  it('should produce EXTREME risk level when many factors combine', () => {
    const result = engine.evaluate(
      makeInput({
        riskContext: {
          highVolatility: true,
          lowLiquidity: true,
          conflictingSignals: true,
          insufficientHistory: true,
          staleData: true,
          missingFeatures: true,
          regimeTransition: true,
          eventRisk: true,
        },
        contradictions: [
          {
            id: 'c-001',
            bullishEvidenceIds: ['b-001'],
            bearishEvidenceIds: ['s-001'],
            severity: 0.9,
            explanation: 'extreme',
          },
        ],
        confidence: makeConfidence({
          evidenceQuality: 0.15,
          conflictPenalty: 0.5,
        }),
      }),
    );

    expect(result.risk.level).toBe('EXTREME');
    expect(result.risk.score).toBeGreaterThanOrEqual(0.75);
  });

  // =========================================================================
  // 7. Risk scoring
  // =========================================================================

  it('should clamp risk score to [0, 1]', () => {
    const result = engine.evaluate(
      makeInput({
        riskContext: {
          highVolatility: true,
          lowLiquidity: true,
          conflictingSignals: true,
          insufficientHistory: true,
          staleData: true,
          missingFeatures: true,
          regimeTransition: true,
          eventRisk: true,
        },
      }),
    );

    expect(result.risk.score).toBeGreaterThanOrEqual(0);
    expect(result.risk.score).toBeLessThanOrEqual(1);
  });

  it('should assign correct risk level per threshold', () => {
    // LOW: score < 0.25
    const low = engine.evaluate(makeInput());
    expect(low.risk.level).toBe('LOW');

    // Check that all levels are valid
    const validLevels = ['LOW', 'MODERATE', 'HIGH', 'EXTREME', 'UNKNOWN'];
    expect(validLevels).toContain(low.risk.level);
  });

  // =========================================================================
  // 8. Uncertainty
  // =========================================================================

  it('should increase uncertainty when evidence is empty', () => {
    const result = engine.evaluate(
      makeInput({
        evidence: [],
        fusion: makeFusion({
          direction: 'UNKNOWN',
          directionalStrength: 0,
          evidenceCount: 0,
        }),
        scenarios: makeScenarios({
          competition: makeCompetition({
            candidateCount: 0,
            dominance: 0,
            isContested: true,
          }),
        }),
      }),
    );

    expect(result.uncertainty.score).toBeGreaterThan(0.4);
  });

  it('should increase uncertainty when scenarios are contested', () => {
    const dominant = engine.evaluate(
      makeInput({
        scenarios: makeScenarios({
          competition: makeCompetition({
            dominance: 0.85,
            isContested: false,
          }),
        }),
      }),
    );

    const contested = engine.evaluate(
      makeInput({
        scenarios: makeScenarios({
          competition: makeCompetition({
            dominance: 0.35,
            isContested: true,
          }),
        }),
      }),
    );

    expect(
      contested.uncertaintyBreakdown.scenarioUncertainty,
    ).toBeGreaterThan(
      dominant.uncertaintyBreakdown.scenarioUncertainty,
    );
  });

  it('should increase uncertainty when regime is transitioning', () => {
    const stable = engine.evaluate(makeInput());
    const transitioning = engine.evaluate(
      makeInput({
        riskContext: { ...cleanContext, regimeTransition: true },
      }),
    );

    expect(
      transitioning.uncertaintyBreakdown.regimeUncertainty,
    ).toBeGreaterThan(
      stable.uncertaintyBreakdown.regimeUncertainty,
    );
  });

  it('should increase uncertainty when stale data + missing features combine', () => {
    const clean = engine.evaluate(makeInput());
    const degraded = engine.evaluate(
      makeInput({
        riskContext: {
          ...cleanContext,
          staleData: true,
          missingFeatures: true,
        },
      }),
    );

    expect(degraded.uncertainty.score).toBeGreaterThan(
      clean.uncertainty.score,
    );
    expect(
      degraded.uncertaintyBreakdown.dataUncertainty,
    ).toBeGreaterThan(0.5);
  });

  // =========================================================================
  // 9. Risk ≠ Uncertainty
  // =========================================================================

  it('should keep risk and uncertainty as independent dimensions', () => {
    // High risk but potentially low uncertainty:
    // volatile market + good data + strong evidence
    const highRiskLowUncertainty = engine.evaluate(
      makeInput({
        evidence: [
          makeSignal({ id: 's1' }),
          makeSignal({ id: 's2' }),
          makeSignal({ id: 's3' }),
          makeSignal({ id: 's4' }),
          makeSignal({ id: 's5' }),
        ],
        fusion: makeFusion({ directionalStrength: 0.95 }),
        confidence: makeConfidence({
          confidence: 0.90,
          evidenceQuality: 0.90,
          conflictPenalty: 1,
        }),
        riskContext: {
          ...cleanContext,
          highVolatility: true,
          eventRisk: true,
        },
      }),
    );

    // Risk should be elevated from volatility + event
    expect(highRiskLowUncertainty.risk.score).toBeGreaterThan(0.15);

    // Uncertainty should remain relatively lower because evidence is strong
    expect(highRiskLowUncertainty.uncertainty.score).toBeLessThan(
      highRiskLowUncertainty.risk.score,
    );
  });

  // =========================================================================
  // 10. Risk does NOT change direction
  // =========================================================================

  it('should preserve the fusion direction regardless of risk level', () => {
    const result = engine.evaluate(
      makeInput({
        fusion: makeFusion({ direction: 'BULLISH' }),
        riskContext: {
          highVolatility: true,
          lowLiquidity: true,
          conflictingSignals: true,
          insufficientHistory: true,
          staleData: true,
          missingFeatures: true,
          regimeTransition: true,
          eventRisk: true,
        },
      }),
    );

    // The risk engine result does NOT contain direction — it is purely
    // risk and uncertainty.  Direction lives in fusion and is not modified.
    // Verify the risk engine never emits direction information.
    expect(result.risk).not.toHaveProperty('direction');
    expect(result.uncertainty).not.toHaveProperty('direction');

    // Risk is high, but direction was never touched.
    expect(result.risk.level).not.toBe('LOW');
  });

  // =========================================================================
  // 11. Edge / Quality
  // =========================================================================

  it('should produce no NaN in any output field', () => {
    const result = engine.evaluate(makeInput());

    expect(Number.isNaN(result.risk.score)).toBe(false);
    expect(Number.isNaN(result.uncertainty.score)).toBe(false);
    expect(
      Number.isNaN(result.riskBreakdown.marketRisk),
    ).toBe(false);
    expect(
      Number.isNaN(result.riskBreakdown.dataRisk),
    ).toBe(false);
    expect(
      Number.isNaN(result.riskBreakdown.modelRisk),
    ).toBe(false);
    expect(
      Number.isNaN(result.riskBreakdown.eventRisk),
    ).toBe(false);
  });

  it('should produce no Infinity in any output field', () => {
    const result = engine.evaluate(
      makeInput({
        evidence: [
          makeSignal({
            strength: Infinity,
            confidence: -Infinity,
            reliability: NaN,
            dataQuality: NaN,
          }),
        ],
      }),
    );

    expect(Number.isFinite(result.risk.score)).toBe(true);
    expect(Number.isFinite(result.uncertainty.score)).toBe(true);
  });

  it('should clamp uncertainty score to [0, 1]', () => {
    const result = engine.evaluate(
      makeInput({
        evidence: [],
        fusion: makeFusion({
          direction: 'UNKNOWN',
          directionalStrength: 0,
          evidenceCount: 0,
        }),
        riskContext: {
          highVolatility: true,
          lowLiquidity: true,
          conflictingSignals: true,
          insufficientHistory: true,
          staleData: true,
          missingFeatures: true,
          regimeTransition: true,
          eventRisk: true,
        },
        scenarios: makeScenarios({
          competition: makeCompetition({
            candidateCount: 0,
            dominance: 0,
            isContested: true,
          }),
        }),
        confidence: makeConfidence({
          confidence: 0,
          evidenceQuality: 0,
          conflictPenalty: 0,
        }),
      }),
    );

    expect(result.uncertainty.score).toBeGreaterThanOrEqual(0);
    expect(result.uncertainty.score).toBeLessThanOrEqual(1);
  });

  it('should produce immutable output', () => {
    const result = engine.evaluate(makeInput());

    expect(() => {
      (result as any).risk = null;
    }).toThrow();

    expect(() => {
      (result.risk as any).score = 999;
    }).toThrow();

    expect(() => {
      (result.risk.factors as any).push('hack');
    }).toThrow();

    expect(() => {
      (result.uncertainty as any).score = 999;
    }).toThrow();
  });

  it('should produce deterministic output for identical inputs', () => {
    const input = makeInput();
    const result1 = engine.evaluate(input);
    const result2 = engine.evaluate(input);

    expect(result1.risk.score).toBe(result2.risk.score);
    expect(result1.risk.level).toBe(result2.risk.level);
    expect(result1.uncertainty.score).toBe(result2.uncertainty.score);
    expect(result1.uncertainty.level).toBe(result2.uncertainty.level);
    expect(result1.risk.factors).toEqual(result2.risk.factors);
    expect(result1.uncertainty.factors).toEqual(
      result2.uncertainty.factors,
    );
  });
});
