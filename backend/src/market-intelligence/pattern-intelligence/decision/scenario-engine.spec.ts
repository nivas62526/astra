import { ScenarioEngine } from './scenario-engine';
import {
  ScenarioEngineInput,
} from './scenario-engine.types';
import {
  DecisionContradiction,
  DecisionDirection,
  EvidenceSignal,
} from './decision-model.types';
import { ConfidenceCalculationResult } from './confidence-engine.types';
import { SignalFusionResult } from './signal-fusion.types';

// ===========================================================================
// 006E-F  Scenario Engine — 25 tests
//
// Categories:
//   Basic generation          (3)
//   Evidence                  (4)
//   Levels                    (3)
//   Competition               (3)
//   Quality                   (6)
//   Edge cases                (6)
// ===========================================================================

describe('006E-F Scenario Engine', () => {
  const engine = new ScenarioEngine();

  // -------------------------------------------------------------------------
  // Shared helpers & fixtures
  // -------------------------------------------------------------------------

  const ts = '2026-10-04T10:00:00.000Z';

  const makeSignal = (
    overrides: Partial<EvidenceSignal> = {},
  ): EvidenceSignal => ({
    id: 'signal-001',
    source: 'technical.rsi',
    category: 'TECHNICAL',
    direction: 'BULLISH',
    strength: 0.8,
    confidence: 0.8,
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

  const makeContradiction = (
    overrides: Partial<DecisionContradiction> = {},
  ): DecisionContradiction => ({
    id: 'contradiction-001',
    bullishEvidenceIds: ['bull-001'],
    bearishEvidenceIds: ['bear-001'],
    severity: 0.6,
    explanation: 'moderate contradiction',
    ...overrides,
  });

  const makeInput = (
    overrides: Partial<ScenarioEngineInput> = {},
  ): ScenarioEngineInput => ({
    evidence: [makeSignal()],
    fusion: makeFusion(),
    contradictions: [],
    confidence: makeConfidence(),
    ...overrides,
  });

  // =========================================================================
  // 1. Basic generation
  // =========================================================================

  describe('Basic generation', () => {
    it('should generate bullish scenarios from bullish evidence', () => {
      const result = engine.evaluate(makeInput());

      const bullish = result.scenarios.filter(
        (s) => s.direction === 'BULLISH',
      );

      expect(bullish.length).toBeGreaterThanOrEqual(1);
      expect(
        bullish.every((s) => s.direction === 'BULLISH'),
      ).toBe(true);
    });

    it('should generate bearish scenarios from bearish evidence', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({
              id: 'bear-001',
              direction: 'BEARISH',
              source: 'pattern.reversal',
              category: 'PATTERN',
            }),
          ],
          fusion: makeFusion({
            direction: 'BEARISH',
            bullishScore: 0,
            bearishScore: 0.5,
            netScore: -0.5,
          }),
        }),
      );

      const bearish = result.scenarios.filter(
        (s) => s.direction === 'BEARISH',
      );

      expect(bearish.length).toBeGreaterThanOrEqual(1);
    });

    it('should generate neutral/consolidation scenario when evidence is balanced', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-001', direction: 'BULLISH' }),
            makeSignal({ id: 'bear-001', direction: 'BEARISH' }),
          ],
          fusion: makeFusion({
            direction: 'NEUTRAL',
            bullishScore: 0.5,
            bearishScore: 0.5,
            netScore: 0,
            directionalStrength: 0,
            evidenceCount: 2,
          }),
          contradictions: [makeContradiction()],
        }),
      );

      const neutral = result.scenarios.filter(
        (s) => s.direction === 'NEUTRAL',
      );

      expect(neutral.length).toBeGreaterThanOrEqual(1);
    });
  });

  // =========================================================================
  // 2. Evidence
  // =========================================================================

  describe('Evidence', () => {
    it('should link supporting evidence IDs to the correct scenario direction', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
          ],
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.6,
            bearishScore: 0.3,
            netScore: 0.3,
            directionalStrength: 0.33,
            evidenceCount: 2,
          }),
          contradictions: [makeContradiction()],
        }),
      );

      const bullishScenarios = result.scenarios.filter(
        (s) => s.direction === 'BULLISH',
      );

      for (const scenario of bullishScenarios) {
        expect(scenario.supportingEvidenceIds).toContain('bull-A');
      }
    });

    it('should link conflicting evidence IDs as opposing evidence on directional scenarios', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
          ],
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.6,
            bearishScore: 0.3,
            netScore: 0.3,
            directionalStrength: 0.33,
            evidenceCount: 2,
          }),
          contradictions: [makeContradiction()],
        }),
      );

      const bullishScenarios = result.scenarios.filter(
        (s) => s.direction === 'BULLISH',
      );

      for (const scenario of bullishScenarios) {
        expect(scenario.conflictingEvidenceIds).toContain('bear-A');
      }
    });

    it('should NOT generate directional scenarios from UNKNOWN-only evidence', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({
              id: 'unk-001',
              direction: 'UNKNOWN',
              strength: 0.5,
            }),
          ],
          fusion: makeFusion({
            direction: 'UNKNOWN',
            bullishScore: 0,
            bearishScore: 0,
            neutralScore: 0,
            totalEvidenceWeight: 0,
            netScore: 0,
            directionalStrength: 0,
          }),
        }),
      );

      expect(result.scenarios.length).toBe(0);
      expect(result.competition.candidateCount).toBe(0);
    });

    it('should handle missing/empty evidence gracefully', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [],
          fusion: makeFusion({
            direction: 'UNKNOWN',
            bullishScore: 0,
            bearishScore: 0,
            neutralScore: 0,
            totalEvidenceWeight: 0,
            netScore: 0,
            directionalStrength: 0,
            evidenceCount: 0,
          }),
        }),
      );

      expect(result.scenarios.length).toBe(0);
      expect(result.competition.isContested).toBe(true);
    });
  });

  // =========================================================================
  // 3. Levels (target, invalidation, trigger ≠ confirmation)
  // =========================================================================

  describe('Levels', () => {
    it('should provide a target zone for directional scenarios', () => {
      const result = engine.evaluate(makeInput());

      const directional = result.scenarios.filter(
        (s) => s.direction !== 'NEUTRAL',
      );

      for (const scenario of directional) {
        expect(scenario.targetZone).not.toBeNull();
        expect(typeof scenario.targetZone).toBe('string');
      }
    });

    it('should provide an invalidation condition for every directional scenario', () => {
      const result = engine.evaluate(makeInput());

      const directional = result.scenarios.filter(
        (s) => s.direction !== 'NEUTRAL',
      );

      for (const scenario of directional) {
        expect(scenario.invalidation).not.toBeNull();
        expect(typeof scenario.invalidation).toBe('string');
        expect(scenario.invalidation!.length).toBeGreaterThan(0);
      }
    });

    it('should enforce trigger ≠ confirmation on every scenario', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
          ],
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.6,
            bearishScore: 0.3,
            netScore: 0.3,
            directionalStrength: 0.33,
            evidenceCount: 2,
          }),
          contradictions: [makeContradiction()],
        }),
      );

      for (const scenario of result.scenarios) {
        expect(scenario.trigger).not.toBe(scenario.confirmation);
      }
    });
  });

  // =========================================================================
  // 4. Competition
  // =========================================================================

  describe('Competition', () => {
    it('should identify a dominant scenario when one direction is strong', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', strength: 0.95, confidence: 0.95, reliability: 0.95, dataQuality: 1 }),
          ],
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.9,
            bearishScore: 0,
            netScore: 0.9,
            directionalStrength: 1,
          }),
        }),
      );

      expect(result.competition.dominance).toBeGreaterThan(0);
      expect(result.competition.primaryDirection).toBe('BULLISH');
    });

    it('should mark competition as contested when scenarios are balanced', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH', strength: 0.7, confidence: 0.7, reliability: 0.7, dataQuality: 0.7 }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH', strength: 0.7, confidence: 0.7, reliability: 0.7, dataQuality: 0.7 }),
          ],
          fusion: makeFusion({
            direction: 'NEUTRAL',
            bullishScore: 0.24,
            bearishScore: 0.24,
            netScore: 0,
            totalEvidenceWeight: 0.48,
            directionalStrength: 0,
            evidenceCount: 2,
          }),
          contradictions: [
            makeContradiction({ severity: 0.9 }),
          ],
        }),
      );

      expect(result.competition.isContested).toBe(true);
    });

    it('should generate multiple ranked scenarios when both directions have evidence', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
          ],
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.6,
            bearishScore: 0.4,
            netScore: 0.2,
            directionalStrength: 0.2,
            evidenceCount: 2,
          }),
          contradictions: [makeContradiction()],
        }),
      );

      expect(result.scenarios.length).toBeGreaterThanOrEqual(3);

      // Verify ranking order — likelihood should be descending
      for (let i = 1; i < result.competition.ranked.length; i++) {
        expect(
          result.competition.ranked[i - 1].likelihood,
        ).toBeGreaterThanOrEqual(
          result.competition.ranked[i].likelihood,
        );
      }
    });
  });

  // =========================================================================
  // 5. Quality
  // =========================================================================

  describe('Quality', () => {
    it('should produce deterministic IDs for each scenario archetype', () => {
      const result = engine.evaluate(makeInput());

      for (const scenario of result.scenarios) {
        expect(scenario.id).toMatch(/^scenario-[a-z-]+$/);
      }

      // Run twice — IDs must be identical
      const result2 = engine.evaluate(makeInput());
      const ids1 = result.scenarios.map((s) => s.id);
      const ids2 = result2.scenarios.map((s) => s.id);
      expect(ids1).toEqual(ids2);
    });

    it('should ensure all likelihoods are bounded ∈ [0, 1]', () => {
      const result = engine.evaluate(makeInput());

      for (const scenario of result.scenarios) {
        expect(scenario.likelihood).toBeGreaterThanOrEqual(0);
        expect(scenario.likelihood).toBeLessThanOrEqual(1);
      }
    });

    it('should ensure scenario likelihoods sum to approximately 1', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
          ],
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.5,
            bearishScore: 0.3,
            netScore: 0.2,
            directionalStrength: 0.25,
            evidenceCount: 2,
          }),
          contradictions: [makeContradiction()],
        }),
      );

      const totalLikelihood = result.scenarios.reduce(
        (sum, s) => sum + s.likelihood,
        0,
      );

      expect(totalLikelihood).toBeCloseTo(1, 2);
    });

    it('should produce no NaN values anywhere in the result', () => {
      const result = engine.evaluate(makeInput());

      for (const s of result.scenarios) {
        expect(Number.isNaN(s.likelihood)).toBe(false);
      }

      expect(Number.isNaN(result.competition.dominance)).toBe(false);
    });

    it('should produce no Infinity values anywhere in the result', () => {
      const result = engine.evaluate(makeInput());

      for (const s of result.scenarios) {
        expect(Number.isFinite(s.likelihood)).toBe(true);
      }

      expect(Number.isFinite(result.competition.dominance)).toBe(true);
    });

    it('should contain only valid directions in generated scenarios', () => {
      const validDirections: DecisionDirection[] = [
        'BULLISH',
        'BEARISH',
        'NEUTRAL',
        'UNKNOWN',
      ];

      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
            makeSignal({ id: 'neut-A', direction: 'NEUTRAL' }),
          ],
          fusion: makeFusion({
            direction: 'BULLISH',
            bullishScore: 0.5,
            bearishScore: 0.3,
            neutralScore: 0.2,
            netScore: 0.2,
            directionalStrength: 0.2,
            evidenceCount: 3,
          }),
          contradictions: [makeContradiction()],
        }),
      );

      for (const s of result.scenarios) {
        expect(validDirections).toContain(s.direction);
      }
    });
  });

  // =========================================================================
  // 6. Edge cases
  // =========================================================================

  describe('Edge cases', () => {
    it('should handle only NEUTRAL evidence', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({
              id: 'neut-001',
              direction: 'NEUTRAL',
              strength: 0.6,
              confidence: 0.7,
              reliability: 0.8,
              dataQuality: 0.9,
            }),
          ],
          fusion: makeFusion({
            direction: 'NEUTRAL',
            bullishScore: 0,
            bearishScore: 0,
            neutralScore: 0.3,
            totalEvidenceWeight: 0.3,
            netScore: 0,
            directionalStrength: 0,
            evidenceCount: 1,
          }),
        }),
      );

      // Should generate at least a neutral/consolidation scenario
      expect(result.scenarios.length).toBeGreaterThanOrEqual(1);

      const neutral = result.scenarios.filter(
        (s) => s.direction === 'NEUTRAL',
      );
      expect(neutral.length).toBeGreaterThanOrEqual(1);
    });

    it('should survive extreme conflict severity', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({ id: 'bull-A', direction: 'BULLISH', strength: 0.9 }),
            makeSignal({ id: 'bear-A', direction: 'BEARISH', strength: 0.9 }),
          ],
          fusion: makeFusion({
            direction: 'NEUTRAL',
            bullishScore: 0.5,
            bearishScore: 0.5,
            netScore: 0,
            directionalStrength: 0,
            evidenceCount: 2,
          }),
          contradictions: [
            makeContradiction({ severity: 1.0 }),
          ],
        }),
      );

      // Must not crash; all likelihoods must be valid
      for (const s of result.scenarios) {
        expect(Number.isFinite(s.likelihood)).toBe(true);
        expect(s.likelihood).toBeGreaterThanOrEqual(0);
        expect(s.likelihood).toBeLessThanOrEqual(1);
      }
    });

    it('should survive NaN/Infinity in evidence fields', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({
              id: 'bad-001',
              direction: 'BULLISH',
              strength: NaN,
              confidence: Infinity,
              reliability: -Infinity,
              dataQuality: NaN,
            }),
          ],
          fusion: makeFusion({
            direction: 'UNKNOWN',
            bullishScore: 0,
            bearishScore: 0,
            netScore: 0,
            directionalStrength: 0,
          }),
        }),
      );

      // NaN/Infinity evidence should clamp to 0 weight → no scenarios
      for (const s of result.scenarios) {
        expect(Number.isNaN(s.likelihood)).toBe(false);
        expect(Number.isFinite(s.likelihood)).toBe(true);
      }
    });

    it('should produce immutable output — scenarios array cannot be modified', () => {
      const result = engine.evaluate(makeInput());

      expect(() => {
        (result.scenarios as any).push({});
      }).toThrow();

      expect(() => {
        (result as any).competition = null;
      }).toThrow();
    });

    it('should handle negative evidence values without crashing', () => {
      const result = engine.evaluate(
        makeInput({
          evidence: [
            makeSignal({
              id: 'neg-001',
              strength: -0.5,
              confidence: -1,
              reliability: -2,
              dataQuality: -0.3,
            }),
          ],
          fusion: makeFusion({
            direction: 'UNKNOWN',
            bullishScore: 0,
            bearishScore: 0,
            netScore: 0,
            directionalStrength: 0,
          }),
        }),
      );

      for (const s of result.scenarios) {
        expect(Number.isFinite(s.likelihood)).toBe(true);
        expect(s.likelihood).toBeGreaterThanOrEqual(0);
      }
    });

    it('should keep scenario likelihood mathematically separate from confidence', () => {
      // Even with identical evidence, changing confidence should NOT change likelihood
      const highConfidence = makeInput({
        evidence: [
          makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
          makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
        ],
        fusion: makeFusion({
          direction: 'BULLISH',
          bullishScore: 0.6,
          bearishScore: 0.3,
          netScore: 0.3,
          directionalStrength: 0.33,
          evidenceCount: 2,
        }),
        confidence: makeConfidence({ confidence: 0.95 }),
        contradictions: [makeContradiction()],
      });

      const lowConfidence = makeInput({
        evidence: [
          makeSignal({ id: 'bull-A', direction: 'BULLISH' }),
          makeSignal({ id: 'bear-A', direction: 'BEARISH' }),
        ],
        fusion: makeFusion({
          direction: 'BULLISH',
          bullishScore: 0.6,
          bearishScore: 0.3,
          netScore: 0.3,
          directionalStrength: 0.33,
          evidenceCount: 2,
        }),
        confidence: makeConfidence({ confidence: 0.30 }),
        contradictions: [makeContradiction()],
      });

      const resultHigh = engine.evaluate(highConfidence);
      const resultLow = engine.evaluate(lowConfidence);

      // Likelihood distributions should be identical — confidence is NOT likelihood
      const likelihoods1 = resultHigh.scenarios.map((s) => s.likelihood);
      const likelihoods2 = resultLow.scenarios.map((s) => s.likelihood);

      expect(likelihoods1).toEqual(likelihoods2);
    });
  });
});
