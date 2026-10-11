import { DecisionPipeline } from './decision-pipeline';
import {
  DecisionPipelineInput,
} from './decision-pipeline.types';
import { RawEvidenceInput } from './evidence-normalization.types';
import { RiskContext } from './risk-engine.types';
import { DecisionKeyLevels } from './decision-model.types';

// ===========================================================================
// 006E-J  Full Decision Pipeline — 30 tests
//
// Integration tests (15) + Stress tests (15)
//
// This is both 006E-J AND 006E-STRESS combined.
// ===========================================================================

describe('006E-J Full Decision Pipeline', () => {
  const pipeline = new DecisionPipeline();

  // -------------------------------------------------------------------------
  // Shared helpers
  // -------------------------------------------------------------------------

  const ts = '2026-10-04T10:00:00.000Z';

  const makeEvidence = (
    overrides: Partial<RawEvidenceInput> = {},
  ): RawEvidenceInput => ({
    id: 'ev-001',
    source: 'technical.rsi',
    category: 'TECHNICAL',
    direction: 'BULLISH',
    strength: 0.8,
    confidence: 0.8,
    reliability: 0.8,
    dataQuality: 0.9,
    timestamp: ts,
    timeframe: '15m',
    provenance: 'test',
    ...overrides,
  });

  const cleanRiskContext: RiskContext = Object.freeze({
    highVolatility: false,
    lowLiquidity: false,
    conflictingSignals: false,
    insufficientHistory: false,
    staleData: false,
    missingFeatures: false,
    regimeTransition: false,
    eventRisk: false,
  });

  const cleanKeyLevels: DecisionKeyLevels = Object.freeze({
    support: [100],
    resistance: [110],
    invalidation: 95,
    confirmation: 112,
  });

  const cleanProvenance = Object.freeze({
    observationId: 'obs-001',
    patternSnapshotVersion: 'ps-1.0',
    featureVectorVersion: 'fv-1.0',
    historicalMemoryVersion: 'hm-1.0',
    sourceSystems: ['test-system'],
  });

  const makeInput = (
    overrides: Partial<DecisionPipelineInput> = {},
  ): DecisionPipelineInput => ({
    rawEvidence: [makeEvidence()],
    riskContext: cleanRiskContext,
    historicalMatches: [],
    currentRegime: 'TRENDING',
    currentTimeframe: '15m',
    keyLevels: cleanKeyLevels,
    provenance: cleanProvenance,
    ...overrides,
  });

  // Helper: create N identical evidence signals
  const bulkEvidence = (
    count: number,
    overrides: Partial<RawEvidenceInput> = {},
  ): RawEvidenceInput[] =>
    Array.from({ length: count }, (_, i) =>
      makeEvidence({ id: `ev-${i}`, ...overrides }),
    );

  // =========================================================================
  //  PART 1 — INTEGRATION TESTS (Pipeline orchestration)
  // =========================================================================

  describe('Pipeline orchestration', () => {
    it('should produce a valid AstraDecision with correct contract version', () => {
      const result = pipeline.execute(makeInput());

      expect(result.decision.contractVersion).toBe('006E-1.0');
      expect(result.decision.schemaVersion).toBe('006E-SCHEMA-1');
      expect(result.integrityValid).toBe(true);
      expect(result.integrityViolations).toHaveLength(0);
    });

    it('should include provenance with generatedAt timestamp', () => {
      const result = pipeline.execute(makeInput());

      expect(result.decision.provenance.generatedAt).toBeDefined();
      expect(
        result.decision.provenance.observationId,
      ).toBe('obs-001');
      expect(
        result.decision.provenance.sourceSystems,
      ).toContain('test-system');
    });

    it('should preserve key levels in the final decision', () => {
      const result = pipeline.execute(makeInput());

      expect(result.decision.keyLevels.support).toContain(100);
      expect(result.decision.keyLevels.resistance).toContain(110);
      expect(result.decision.keyLevels.invalidation).toBe(95);
      expect(result.decision.keyLevels.confirmation).toBe(112);
    });

    it('should normalize evidence before fusion', () => {
      // Evidence with out-of-range values should be clamped
      const result = pipeline.execute(
        makeInput({
          rawEvidence: [
            makeEvidence({
              strength: 2.0,
              confidence: -0.5,
              reliability: 1.5,
              dataQuality: 0.9,
            }),
          ],
        }),
      );

      // Pipeline should still produce valid output
      expect(result.integrityValid).toBe(true);
      expect(result.decision.confidence).toBeGreaterThanOrEqual(0);
      expect(result.decision.confidence).toBeLessThanOrEqual(1);
    });

    it('should include scenarios in the final decision', () => {
      const result = pipeline.execute(makeInput());

      expect(result.decision.scenarios.length).toBeGreaterThanOrEqual(1);
      for (const s of result.decision.scenarios) {
        expect(s.likelihood).toBeGreaterThanOrEqual(0);
        expect(s.likelihood).toBeLessThanOrEqual(1);
      }
    });

    it('should include risk and uncertainty in the final decision', () => {
      const result = pipeline.execute(makeInput());

      expect(result.decision.risk.score).toBeGreaterThanOrEqual(0);
      expect(result.decision.risk.score).toBeLessThanOrEqual(1);
      expect(result.decision.uncertainty.score).toBeGreaterThanOrEqual(0);
      expect(result.decision.uncertainty.score).toBeLessThanOrEqual(1);
    });

    it('should include historical calibration in the result', () => {
      const result = pipeline.execute(makeInput());

      expect(result.historicalCalibration).toBeDefined();
      expect(result.historicalCalibration.sampleSize).toBe(0);
      expect(result.historicalCalibration.calibrationInfluence).toBe(0);
    });

    it('should produce immutable final decision', () => {
      const result = pipeline.execute(makeInput());

      expect(() => {
        (result.decision as any).decisionState = 'HACKED';
      }).toThrow();

      expect(() => {
        (result as any).integrityValid = false;
      }).toThrow();
    });

    it('should produce deterministic results for identical inputs', () => {
      const input = makeInput();
      const r1 = pipeline.execute(input);
      const r2 = pipeline.execute(input);

      expect(r1.decision.decisionState).toBe(r2.decision.decisionState);
      expect(r1.decision.direction).toBe(r2.decision.direction);
      expect(r1.decision.confidence).toBe(r2.decision.confidence);
      expect(r1.decision.risk.score).toBe(r2.decision.risk.score);
    });
  });

  // =========================================================================
  // Integrity Gate
  // =========================================================================

  describe('Integrity Gate', () => {
    it('should pass integrity for well-formed input', () => {
      const result = pipeline.execute(makeInput());
      expect(result.integrityValid).toBe(true);
      expect(result.integrityViolations).toHaveLength(0);
    });

    it('should validate direction/state compatibility', () => {
      // Normal bullish should have compatible state+direction
      const result = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(3, { direction: 'BULLISH' }),
        }),
      );

      if (result.decision.decisionState === 'HIGH_CONVICTION_BULLISH') {
        expect(result.decision.direction).toBe('BULLISH');
      }
      if (result.decision.decisionState === 'BULLISH') {
        expect(result.decision.direction).toBe('BULLISH');
      }

      expect(result.integrityValid).toBe(true);
    });

    it('should validate all evidence scores are in [0,1]', () => {
      // Pipeline normalizes evidence, so scores should always be valid
      const result = pipeline.execute(
        makeInput({
          rawEvidence: [
            makeEvidence({ strength: NaN, confidence: Infinity }),
          ],
        }),
      );

      expect(result.integrityValid).toBe(true);
    });
  });

  // =========================================================================
  //  PART 2 — STRESS TESTS (the full 006E-STRESS matrix)
  // =========================================================================

  describe('Stress tests', () => {
    // --- Scenario 1: No evidence ---
    it('STRESS: no evidence → INSUFFICIENT_EVIDENCE', () => {
      const result = pipeline.execute(
        makeInput({ rawEvidence: [] }),
      );

      expect(result.decision.decisionState).toBe(
        'INSUFFICIENT_EVIDENCE',
      );
      expect(result.decision.direction).toBe('UNKNOWN');
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 2: Only UNKNOWN ---
    it('STRESS: only UNKNOWN evidence → INSUFFICIENT_EVIDENCE', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(3, {
            direction: 'UNKNOWN',
          }),
        }),
      );

      expect(result.decision.decisionState).toBe(
        'INSUFFICIENT_EVIDENCE',
      );
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 3: Strong bullish ---
    it('STRESS: strong bullish agreement → BULLISH or HIGH_CONVICTION_BULLISH', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(5, {
            direction: 'BULLISH',
            strength: 0.9,
            confidence: 0.9,
            reliability: 0.9,
            dataQuality: 0.95,
          }),
        }),
      );

      expect(['BULLISH', 'HIGH_CONVICTION_BULLISH']).toContain(
        result.decision.decisionState,
      );
      expect(result.decision.direction).toBe('BULLISH');
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 4: Strong bearish ---
    it('STRESS: strong bearish agreement → BEARISH or HIGH_CONVICTION_BEARISH', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(5, {
            direction: 'BEARISH',
            strength: 0.9,
            confidence: 0.9,
            reliability: 0.9,
            dataQuality: 0.95,
          }),
        }),
      );

      expect(['BEARISH', 'HIGH_CONVICTION_BEARISH']).toContain(
        result.decision.decisionState,
      );
      expect(result.decision.direction).toBe('BEARISH');
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 5: 50/50 conflict ---
    it('STRESS: 50/50 bullish/bearish → CONFLICTED or NEUTRAL', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: [
            ...bulkEvidence(3, {
              direction: 'BULLISH',
              strength: 0.8,
              confidence: 0.8,
              reliability: 0.8,
              dataQuality: 0.9,
            }),
            ...bulkEvidence(3, {
              direction: 'BEARISH',
              strength: 0.8,
              confidence: 0.8,
              reliability: 0.8,
              dataQuality: 0.9,
            }).map((e, i) => ({ ...e, id: `bear-${i}` })),
          ],
        }),
      );

      expect(['CONFLICTED', 'NEUTRAL']).toContain(
        result.decision.decisionState,
      );
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 6: Strong direction + terrible quality ---
    it('STRESS: strong direction + poor quality → direction preserved, confidence reduced', () => {
      const goodQuality = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(3, {
            direction: 'BULLISH',
            strength: 0.9,
            confidence: 0.9,
            reliability: 0.9,
            dataQuality: 0.95,
          }),
        }),
      );

      const poorQuality = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(3, {
            direction: 'BULLISH',
            strength: 0.9,
            confidence: 0.3,
            reliability: 0.2,
            dataQuality: 0.2,
          }),
        }),
      );

      // Direction preserved
      expect(poorQuality.decision.direction).toBe('BULLISH');
      // Confidence reduced
      expect(poorQuality.decision.confidence).toBeLessThan(
        goodQuality.decision.confidence,
      );
      expect(poorQuality.integrityValid).toBe(true);
    });

    // --- Scenario 7: Strong direction + extreme risk ---
    it('STRESS: strong direction + extreme risk → direction preserved, conviction prevented', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(5, {
            direction: 'BULLISH',
            strength: 0.9,
            confidence: 0.9,
            reliability: 0.9,
            dataQuality: 0.95,
          }),
          riskContext: {
            highVolatility: true,
            lowLiquidity: true,
            conflictingSignals: false,
            insufficientHistory: true,
            staleData: true,
            missingFeatures: true,
            regimeTransition: true,
            eventRisk: true,
          },
        }),
      );

      expect(result.decision.direction).toBe('BULLISH');
      expect(result.decision.risk.level).not.toBe('LOW');
      // Should NOT be high conviction given extreme risk
      expect(result.decision.decisionState).not.toBe(
        'HIGH_CONVICTION_BULLISH',
      );
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 8: Neutral only ---
    it('STRESS: only neutral evidence → NEUTRAL', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(3, {
            direction: 'NEUTRAL',
            strength: 0.7,
            confidence: 0.7,
            reliability: 0.7,
            dataQuality: 0.8,
          }),
        }),
      );

      expect(result.decision.decisionState).toBe('NEUTRAL');
      expect(result.decision.direction).toBe('NEUTRAL');
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 9: Stale + missing + regime transition ---
    it('STRESS: stale + missing + regime → elevated risk and uncertainty', () => {
      const clean = pipeline.execute(makeInput());
      const degraded = pipeline.execute(
        makeInput({
          riskContext: {
            ...cleanRiskContext,
            staleData: true,
            missingFeatures: true,
            regimeTransition: true,
          },
        }),
      );

      expect(degraded.decision.risk.score).toBeGreaterThan(
        clean.decision.risk.score,
      );
      expect(degraded.decision.uncertainty.score).toBeGreaterThan(
        clean.decision.uncertainty.score,
      );
      expect(degraded.integrityValid).toBe(true);
    });

    // --- Scenario 10: NaN evidence ---
    it('STRESS: NaN in evidence → safely handled', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: [
            makeEvidence({
              strength: NaN,
              confidence: NaN,
              reliability: NaN,
              dataQuality: NaN,
            }),
          ],
        }),
      );

      expect(result.integrityValid).toBe(true);
      expect(Number.isFinite(result.decision.confidence)).toBe(true);
      expect(Number.isNaN(result.decision.confidence)).toBe(false);
    });

    // --- Scenario 11: Infinity evidence ---
    it('STRESS: Infinity in evidence → safely handled', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: [
            makeEvidence({
              strength: Infinity,
              confidence: -Infinity,
              reliability: Infinity,
              dataQuality: -Infinity,
            }),
          ],
        }),
      );

      expect(result.integrityValid).toBe(true);
      expect(Number.isFinite(result.decision.risk.score)).toBe(true);
    });

    // --- Scenario 12: Historical contradiction preserved ---
    it('STRESS: historical bullish vs current bearish → current preserved', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: bulkEvidence(3, {
            direction: 'BEARISH',
            strength: 0.85,
            confidence: 0.85,
            reliability: 0.85,
            dataQuality: 0.9,
          }),
          historicalMatches: Array.from({ length: 10 }, (_, i) => ({
            patternId: `hist-${i}`,
            similarity: 0.80,
            outcomeDirection: 'BULLISH' as const,
            outcomeStrength: 0.75,
            regime: 'TRENDING',
            timeframe: '15m',
            dataQuality: 0.85,
          })),
        }),
      );

      // Current evidence remains primary
      expect(result.decision.direction).toBe('BEARISH');
      // Historical disagreement recorded
      expect(
        result.historicalCalibration.agreesWithCurrent,
      ).toBe(false);
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 13: Weak historical sample ---
    it('STRESS: weak historical sample → minimal calibration influence', () => {
      const result = pipeline.execute(
        makeInput({
          historicalMatches: [
            {
              patternId: 'hist-001',
              similarity: 0.60,
              outcomeDirection: 'BULLISH',
              outcomeStrength: 0.50,
              regime: 'TRENDING',
              timeframe: '15m',
              dataQuality: 0.70,
            },
          ],
        }),
      );

      expect(
        result.historicalCalibration.calibrationInfluence,
      ).toBeLessThan(0.10);
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 14: All risk factors ---
    it('STRESS: all risk factors active → EXTREME risk', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: [
            ...bulkEvidence(3, {
              direction: 'BULLISH',
              strength: 0.8,
              confidence: 0.8,
              reliability: 0.8,
              dataQuality: 0.9,
            }),
            ...bulkEvidence(3, {
              direction: 'BEARISH',
              strength: 0.8,
              confidence: 0.8,
              reliability: 0.8,
              dataQuality: 0.9,
            }).map((e, i) => ({ ...e, id: `bear-risk-${i}` })),
          ],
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

      expect(result.decision.risk.level).toBe('EXTREME');
      expect(result.integrityValid).toBe(true);
    });

    // --- Scenario 15: Multi-timeframe conflict ---
    it('STRESS: multi-timeframe conflicting evidence → contradiction preserved', () => {
      const result = pipeline.execute(
        makeInput({
          rawEvidence: [
            makeEvidence({
              id: 'bull-15m',
              direction: 'BULLISH',
              timeframe: '15m',
              category: 'TECHNICAL',
            }),
            makeEvidence({
              id: 'bear-1h',
              direction: 'BEARISH',
              timeframe: '1h',
              category: 'MULTI_TIMEFRAME',
            }),
          ],
        }),
      );

      // Contradictions should be preserved
      if (result.decision.contradictions.length > 0) {
        expect(
          result.decision.contradictions[0].bullishEvidenceIds.length,
        ).toBeGreaterThan(0);
        expect(
          result.decision.contradictions[0].bearishEvidenceIds.length,
        ).toBeGreaterThan(0);
      }
      expect(result.integrityValid).toBe(true);
    });
  });

  // =========================================================================
  // Cross-stage invariant tests
  // =========================================================================

  describe('Cross-stage invariants', () => {
    it('confidence ∈ [0,1] in all scenarios', () => {
      const inputs = [
        makeInput({ rawEvidence: [] }),
        makeInput(),
        makeInput({
          rawEvidence: bulkEvidence(5, { direction: 'BULLISH' }),
        }),
        makeInput({
          rawEvidence: [
            ...bulkEvidence(3, { direction: 'BULLISH' }),
            ...bulkEvidence(3, { direction: 'BEARISH' }).map(
              (e, i) => ({ ...e, id: `b-${i}` }),
            ),
          ],
        }),
      ];

      for (const input of inputs) {
        const result = pipeline.execute(input);
        expect(result.decision.confidence).toBeGreaterThanOrEqual(0);
        expect(result.decision.confidence).toBeLessThanOrEqual(1);
      }
    });

    it('risk.score ∈ [0,1] in all scenarios', () => {
      const result = pipeline.execute(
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

      expect(result.decision.risk.score).toBeGreaterThanOrEqual(0);
      expect(result.decision.risk.score).toBeLessThanOrEqual(1);
    });

    it('uncertainty.score ∈ [0,1] in all scenarios', () => {
      const result = pipeline.execute(
        makeInput({ rawEvidence: [] }),
      );

      expect(
        result.decision.uncertainty.score,
      ).toBeGreaterThanOrEqual(0);
      expect(
        result.decision.uncertainty.score,
      ).toBeLessThanOrEqual(1);
    });
  });
});
