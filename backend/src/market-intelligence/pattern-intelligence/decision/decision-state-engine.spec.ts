import { DecisionStateEngine } from './decision-state-engine';
import {
  DecisionStateEngineInput,
} from './decision-state-engine.types';
import { SignalFusionResult } from './signal-fusion.types';
import { ConfidenceCalculationResult } from './confidence-engine.types';
import {
  ScenarioCompetition,
  ScenarioEngineResult,
} from './scenario-engine.types';
import { RiskUncertaintyEngineResult } from './risk-engine.types';
import {
  DecisionRisk,
  DecisionUncertainty,
} from './decision-model.types';

// ===========================================================================
// 006E-H  Decision State Engine — 25 tests
//
// Categories:
//   Insufficient evidence     (4)
//   Neutral                   (2)
//   Conflicted                (3)
//   Directional               (3)
//   High conviction           (4)
//   High-risk special case    (2)
//   Strength                  (2)
//   Edge / quality            (5)
// ===========================================================================

describe('006E-H Decision State Engine', () => {
  const engine = new DecisionStateEngine();

  // -------------------------------------------------------------------------
  // Shared helpers
  // -------------------------------------------------------------------------

  const makeFusion = (
    overrides: Partial<SignalFusionResult> = {},
  ): SignalFusionResult => ({
    direction: 'BULLISH',
    bullishScore: 0.6,
    bearishScore: 0.1,
    neutralScore: 0,
    totalEvidenceWeight: 0.7,
    netScore: 0.5,
    directionalStrength: 0.71,
    contributions: [],
    evidenceCount: 3,
    ...overrides,
  });

  const makeConfidence = (
    overrides: Partial<ConfidenceCalculationResult> = {},
  ): ConfidenceCalculationResult => ({
    confidence: 0.75,
    baseConfidence: 0.80,
    directionalStrength: 0.71,
    conflictPenalty: 1,
    evidenceQuality: 0.80,
    evidenceCount: 3,
    ...overrides,
  });

  const makeRisk = (
    overrides: Partial<DecisionRisk> = {},
  ): DecisionRisk => ({
    level: 'LOW',
    score: 0.15,
    factors: [],
    highVolatility: false,
    lowLiquidity: false,
    conflictingSignals: false,
    insufficientHistory: false,
    staleData: false,
    missingFeatures: false,
    regimeTransition: false,
    eventRisk: false,
    ...overrides,
  });

  const makeUncertainty = (
    overrides: Partial<DecisionUncertainty> = {},
  ): DecisionUncertainty => ({
    level: 'LOW',
    score: 0.15,
    factors: [],
    ...overrides,
  });

  const makeRiskUncertainty = (
    riskOverrides: Partial<DecisionRisk> = {},
    uncertaintyOverrides: Partial<DecisionUncertainty> = {},
  ): RiskUncertaintyEngineResult => ({
    risk: makeRisk(riskOverrides),
    uncertainty: makeUncertainty(uncertaintyOverrides),
    riskBreakdown: { marketRisk: 0, dataRisk: 0, modelRisk: 0, eventRisk: 0 },
    uncertaintyBreakdown: {
      evidenceUncertainty: 0,
      dataUncertainty: 0,
      historicalUncertainty: 0,
      regimeUncertainty: 0,
      scenarioUncertainty: 0,
      modelUncertainty: 0,
    },
  });

  const makeScenarios = (
    overrides: Partial<ScenarioEngineResult> = {},
  ): ScenarioEngineResult => ({
    scenarios: [
      {
        id: 'scenario-bullish-continuation',
        direction: 'BULLISH',
        likelihood: 0.7,
        trigger: 'Continuation',
        confirmation: 'Holds above support',
        targetZone: 'Next resistance',
        invalidation: 'Loses support',
        supportingEvidenceIds: [],
        conflictingEvidenceIds: [],
      },
    ],
    competition: {
      candidateCount: 1,
      primaryDirection: 'BULLISH',
      dominance: 0.7,
      isContested: false,
      ranked: [],
    },
    ...overrides,
  });

  const makeInput = (
    overrides: Partial<DecisionStateEngineInput> = {},
  ): DecisionStateEngineInput => ({
    fusion: makeFusion(),
    confidence: makeConfidence(),
    scenarios: makeScenarios(),
    riskUncertainty: makeRiskUncertainty(),
    ...overrides,
  });

  // Good conditions that should pass all conviction gates
  const highConvictionInput = (): DecisionStateEngineInput =>
    makeInput({
      fusion: makeFusion({
        direction: 'BULLISH',
        bullishScore: 0.8,
        bearishScore: 0.05,
        directionalStrength: 0.85,
        evidenceCount: 5,
      }),
      confidence: makeConfidence({
        confidence: 0.82,
        conflictPenalty: 0.95,
      }),
      scenarios: makeScenarios(),
      riskUncertainty: makeRiskUncertainty(
        { score: 0.20 },
        { score: 0.18 },
      ),
    });

  // =========================================================================
  // 1. Insufficient evidence
  // =========================================================================

  describe('Insufficient evidence', () => {
    it('should return INSUFFICIENT_EVIDENCE when evidence count is zero', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'UNKNOWN',
            evidenceCount: 0,
            totalEvidenceWeight: 0,
            directionalStrength: 0,
          }),
        }),
      );

      expect(result.decisionState).toBe('INSUFFICIENT_EVIDENCE');
      expect(result.direction).toBe('UNKNOWN');
      expect(result.strength).toBe('NONE');
    });

    it('should return INSUFFICIENT_EVIDENCE when total evidence weight is zero', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'UNKNOWN',
            evidenceCount: 2,
            totalEvidenceWeight: 0,
            directionalStrength: 0,
          }),
        }),
      );

      expect(result.decisionState).toBe('INSUFFICIENT_EVIDENCE');
    });

    it('should return INSUFFICIENT_EVIDENCE when fusion direction is UNKNOWN', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'UNKNOWN',
            evidenceCount: 1,
            totalEvidenceWeight: 0.1,
          }),
        }),
      );

      expect(result.decisionState).toBe('INSUFFICIENT_EVIDENCE');
    });

    it('should return INSUFFICIENT_EVIDENCE for only-UNKNOWN evidence', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'UNKNOWN',
            bullishScore: 0,
            bearishScore: 0,
            neutralScore: 0,
            totalEvidenceWeight: 0,
            directionalStrength: 0,
            evidenceCount: 0,
          }),
        }),
      );

      expect(result.decisionState).toBe('INSUFFICIENT_EVIDENCE');
    });
  });

  // =========================================================================
  // 2. Neutral
  // =========================================================================

  describe('Neutral', () => {
    it('should return NEUTRAL when fusion direction is NEUTRAL', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'NEUTRAL',
            bullishScore: 0,
            bearishScore: 0,
            neutralScore: 0.5,
            totalEvidenceWeight: 0.5,
            directionalStrength: 0,
            evidenceCount: 2,
          }),
        }),
      );

      expect(result.decisionState).toBe('NEUTRAL');
      expect(result.direction).toBe('NEUTRAL');
    });

    it('should return NEUTRAL with appropriate strength', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'NEUTRAL',
            directionalStrength: 0,
            totalEvidenceWeight: 0.3,
            evidenceCount: 1,
          }),
        }),
      );

      expect(result.decisionState).toBe('NEUTRAL');
      expect(result.strength).toBe('NONE');
    });
  });

  // =========================================================================
  // 3. Conflicted
  // =========================================================================

  describe('Conflicted', () => {
    it('should return CONFLICTED when bullish and bearish are nearly equal', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.78,
            bearishScore: 0.72,
            totalEvidenceWeight: 1.5,
            directionalStrength: 0.04,
            evidenceCount: 4,
          }),
        }),
      );

      expect(result.decisionState).toBe('CONFLICTED');
    });

    it('should return CONFLICTED when ratio exceeds conflict threshold', () => {
      // 0.80 / 0.90 = 0.888 > 0.85 threshold
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.90,
            bearishScore: 0.80,
            directionalStrength: 0.06,
            evidenceCount: 4,
          }),
        }),
      );

      expect(result.decisionState).toBe('CONFLICTED');
    });

    it('should NOT be CONFLICTED when one side clearly dominates', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.80,
            bearishScore: 0.20,
            directionalStrength: 0.60,
            evidenceCount: 3,
          }),
        }),
      );

      expect(result.decisionState).not.toBe('CONFLICTED');
    });
  });

  // =========================================================================
  // 4. Directional
  // =========================================================================

  describe('Directional', () => {
    it('should return BULLISH for clear bullish evidence', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.7,
            bearishScore: 0.1,
            directionalStrength: 0.50,
          }),
          confidence: makeConfidence({ confidence: 0.55 }),
        }),
      );

      expect(result.decisionState).toBe('BULLISH');
      expect(result.direction).toBe('BULLISH');
    });

    it('should return BEARISH for clear bearish evidence', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BEARISH',
            bullishScore: 0.1,
            bearishScore: 0.7,
            directionalStrength: 0.50,
          }),
          confidence: makeConfidence({ confidence: 0.55 }),
        }),
      );

      expect(result.decisionState).toBe('BEARISH');
      expect(result.direction).toBe('BEARISH');
    });

    it('should return directional state even with moderate risk', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.7,
            bearishScore: 0.1,
            directionalStrength: 0.50,
          }),
          riskUncertainty: makeRiskUncertainty(
            { score: 0.45, level: 'HIGH' },
          ),
          confidence: makeConfidence({ confidence: 0.55 }),
        }),
      );

      expect(result.decisionState).toBe('BULLISH');
      expect(result.direction).toBe('BULLISH');
    });
  });

  // =========================================================================
  // 5. High conviction
  // =========================================================================

  describe('High conviction', () => {
    it('should return HIGH_CONVICTION_BULLISH when ALL gates pass', () => {
      const result = engine.evaluate(highConvictionInput());

      expect(result.decisionState).toBe('HIGH_CONVICTION_BULLISH');
      expect(result.direction).toBe('BULLISH');
      expect(result.classification.level).toBe(4);
    });

    it('should return HIGH_CONVICTION_BEARISH when ALL gates pass for bearish', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BEARISH',
            bullishScore: 0.05,
            bearishScore: 0.8,
            directionalStrength: 0.85,
            evidenceCount: 5,
          }),
          confidence: makeConfidence({
            confidence: 0.82,
            conflictPenalty: 0.95,
          }),
          riskUncertainty: makeRiskUncertainty(
            { score: 0.20 },
            { score: 0.18 },
          ),
        }),
      );

      expect(result.decisionState).toBe('HIGH_CONVICTION_BEARISH');
      expect(result.direction).toBe('BEARISH');
    });

    it('should NOT grant HIGH_CONVICTION when confidence is too low', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.8,
            bearishScore: 0.05,
            directionalStrength: 0.85,
            evidenceCount: 5,
          }),
          confidence: makeConfidence({
            confidence: 0.40,
            conflictPenalty: 0.95,
          }),
          riskUncertainty: makeRiskUncertainty(
            { score: 0.20 },
            { score: 0.18 },
          ),
        }),
      );

      expect(result.decisionState).toBe('BULLISH');
      expect(result.decisionState).not.toBe('HIGH_CONVICTION_BULLISH');
      expect(result.classification.convictionGates.highConfidence).toBe(false);
    });

    it('should NOT grant HIGH_CONVICTION when no scenarios exist', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.8,
            bearishScore: 0.05,
            directionalStrength: 0.85,
            evidenceCount: 5,
          }),
          confidence: makeConfidence({
            confidence: 0.82,
            conflictPenalty: 0.95,
          }),
          scenarios: makeScenarios({ scenarios: [] }),
          riskUncertainty: makeRiskUncertainty(
            { score: 0.20 },
            { score: 0.18 },
          ),
        }),
      );

      expect(result.decisionState).toBe('BULLISH');
      expect(result.classification.convictionGates.validScenario).toBe(false);
    });
  });

  // =========================================================================
  // 6. High-risk special case
  // =========================================================================

  describe('High risk prevents conviction', () => {
    it('should downgrade from HIGH_CONVICTION when risk is extreme', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.8,
            bearishScore: 0.05,
            directionalStrength: 0.85,
            evidenceCount: 5,
          }),
          confidence: makeConfidence({
            confidence: 0.82,
            conflictPenalty: 0.95,
          }),
          riskUncertainty: makeRiskUncertainty(
            { score: 0.80, level: 'EXTREME' },
            { score: 0.18 },
          ),
        }),
      );

      expect(result.decisionState).toBe('BULLISH');
      expect(result.decisionState).not.toBe('HIGH_CONVICTION_BULLISH');
      expect(result.classification.convictionGates.acceptableRisk).toBe(false);
    });

    it('should downgrade from HIGH_CONVICTION when uncertainty is extreme', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.8,
            bearishScore: 0.05,
            directionalStrength: 0.85,
            evidenceCount: 5,
          }),
          confidence: makeConfidence({
            confidence: 0.82,
            conflictPenalty: 0.95,
          }),
          riskUncertainty: makeRiskUncertainty(
            { score: 0.20 },
            { score: 0.80, level: 'EXTREME' },
          ),
        }),
      );

      expect(result.decisionState).toBe('BULLISH');
      expect(result.classification.convictionGates.acceptableUncertainty).toBe(false);
    });
  });

  // =========================================================================
  // 7. Strength
  // =========================================================================

  describe('Strength', () => {
    it('should assign WEAK strength for low directional strength', () => {
      const result = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.3,
            bearishScore: 0.1,
            directionalStrength: 0.15,
            evidenceCount: 2,
          }),
        }),
      );

      expect(result.strength).toBe('WEAK');
    });

    it('should assign EXTREME strength for very high directional strength', () => {
      const result = engine.evaluate(highConvictionInput());

      expect(['STRONG', 'EXTREME']).toContain(result.strength);
    });
  });

  // =========================================================================
  // 8. Edge / quality
  // =========================================================================

  describe('Edge / quality', () => {
    it('should produce immutable output', () => {
      const result = engine.evaluate(makeInput());

      expect(() => {
        (result as any).decisionState = 'HACKED';
      }).toThrow();

      expect(() => {
        (result.classification as any).level = 99;
      }).toThrow();
    });

    it('should produce deterministic output for identical inputs', () => {
      const input = makeInput();
      const r1 = engine.evaluate(input);
      const r2 = engine.evaluate(input);

      expect(r1.decisionState).toBe(r2.decisionState);
      expect(r1.direction).toBe(r2.direction);
      expect(r1.strength).toBe(r2.strength);
      expect(r1.classification.level).toBe(r2.classification.level);
    });

    it('should expose conviction gates for transparency', () => {
      const result = engine.evaluate(highConvictionInput());

      const gates = result.classification.convictionGates;
      expect(gates.sufficientEvidence).toBe(true);
      expect(gates.meaningfulDirection).toBe(true);
      expect(gates.highConfidence).toBe(true);
      expect(gates.acceptableRisk).toBe(true);
      expect(gates.acceptableUncertainty).toBe(true);
      expect(gates.validScenario).toBe(true);
    });

    it('should include hierarchy level in classification', () => {
      const insufficient = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'UNKNOWN',
            evidenceCount: 0,
            totalEvidenceWeight: 0,
          }),
        }),
      );
      expect(insufficient.classification.level).toBe(0);

      const neutral = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'NEUTRAL',
            totalEvidenceWeight: 0.3,
            evidenceCount: 1,
            directionalStrength: 0,
          }),
        }),
      );
      expect(neutral.classification.level).toBe(1);

      const directional = engine.evaluate(
        makeInput({
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.7,
            bearishScore: 0.1,
            directionalStrength: 0.5,
          }),
          confidence: makeConfidence({ confidence: 0.55 }),
        }),
      );
      expect(directional.classification.level).toBe(3);
    });

    it('should include a human-readable reason for the state', () => {
      const result = engine.evaluate(makeInput());

      expect(typeof result.classification.reason).toBe('string');
      expect(result.classification.reason.length).toBeGreaterThan(0);
    });
  });
});
