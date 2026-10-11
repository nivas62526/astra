import { ConfidenceEngine } from './confidence-engine';
import {
  ConfidenceCalculationInput,
} from './confidence-engine.types';
import { EvidenceSignal } from './decision-model.types';
import { SignalFusionResult } from './signal-fusion.types';

describe('006E-E Confidence Engine', () => {
  const service = new ConfidenceEngine();

  const bullish: EvidenceSignal = {
    id: 'bullish-001',
    source: 'technical.rsi',
    category: 'TECHNICAL',
    direction: 'BULLISH',
    strength: 0.9,
    confidence: 0.9,
    reliability: 0.9,
    dataQuality: 1,
    timestamp: '2026-10-04T10:00:00.000Z',
    timeframe: '15m',
    provenance: '006E-B',
  };

  const bearish: EvidenceSignal = {
    id: 'bearish-001',
    source: 'pattern.reversal',
    category: 'PATTERN',
    direction: 'BEARISH',
    strength: 0.9,
    confidence: 0.9,
    reliability: 0.9,
    dataQuality: 1,
    timestamp: '2026-10-04T10:00:00.000Z',
    timeframe: '15m',
    provenance: '006E-B',
  };

  const bullishFusion: SignalFusionResult = {
    direction: 'BULLISH',
    bullishScore: 0.6561,
    bearishScore: 0,
    neutralScore: 0,
    totalEvidenceWeight: 0.6561,
    netScore: 0.6561,
    directionalStrength: 1,
    contributions: [],
    evidenceCount: 1,
  };

  const conflictedFusion: SignalFusionResult = {
    direction: 'NEUTRAL',
    bullishScore: 0.6561,
    bearishScore: 0.6561,
    neutralScore: 0,
    totalEvidenceWeight: 1.3122,
    netScore: 0,
    directionalStrength: 0,
    contributions: [],
    evidenceCount: 2,
  };

  const input = (
    overrides: Partial<ConfidenceCalculationInput> = {},
  ): ConfidenceCalculationInput => ({
    evidence: [bullish],
    fusion: bullishFusion,
    contradictions: [],
    ...overrides,
  });

  it('should produce zero confidence with no evidence', () => {
    const result = service.calculate(
      input({
        evidence: [],
        fusion: {
          ...bullishFusion,
          directionalStrength: 0,
          evidenceCount: 0,
        },
      }),
    );

    expect(result.confidence).toBe(0);
    expect(result.evidenceQuality).toBe(0);
  });

  it('should produce high confidence for strong directional high-quality evidence', () => {
    const result = service.calculate(
      input(),
    );

    expect(result.confidence).toBeGreaterThan(0.5);
    expect(result.confidence).toBeLessThanOrEqual(1);
  });

  it('should preserve directional strength separately from confidence', () => {
    const result = service.calculate(
      input(),
    );

    expect(result.directionalStrength).toBe(1);
    expect(result.confidence).toBeLessThan(1);
  });

  it('should reduce confidence when evidence quality is weak', () => {
    const weakEvidence: EvidenceSignal = {
      ...bullish,
      id: 'bullish-weak',
      confidence: 0.2,
      reliability: 0.3,
      dataQuality: 0.4,
    };

    const result = service.calculate(
      input({
        evidence: [weakEvidence],
      }),
    );

    expect(result.confidence).toBeLessThan(0.5);
  });

  it('should produce zero confidence for zero directional strength', () => {
    const result = service.calculate(
      input({
        fusion: conflictedFusion,
        evidence: [
          bullish,
          bearish,
        ],
      }),
    );

    expect(result.confidence).toBe(0);
  });

  it('should reduce confidence when contradiction severity increases', () => {
    const lowConflict = service.calculate(
      input({
        contradictions: [
          {
            severity: 0.2,
          } as any,
        ],
      }),
    );

    const highConflict = service.calculate(
      input({
        contradictions: [
          {
            severity: 0.9,
          } as any,
        ],
      }),
    );

    expect(
      highConflict.confidence,
    ).toBeLessThan(
      lowConflict.confidence,
    );
  });

  it('should apply no conflict penalty when there are no contradictions', () => {
    const result = service.calculate(
      input(),
    );

    expect(result.conflictPenalty).toBe(1);
  });

  it('should apply stronger penalty to stronger contradictions', () => {
    const result = service.calculate(
      input({
        contradictions: [
          {
            severity: 0.8,
          } as any,
        ],
      }),
    );

    expect(result.conflictPenalty).toBe(0.6);
  });

  it('should clamp confidence to the range 0 to 1', () => {
    const result = service.calculate(
      input({
        evidence: [
          {
            ...bullish,
            strength: 2,
            confidence: 2,
            reliability: 2,
            dataQuality: 2,
          },
        ],
      }),
    );

    expect(result.confidence).toBeGreaterThanOrEqual(0);
    expect(result.confidence).toBeLessThanOrEqual(1);
  });

  it('should preserve evidence count', () => {
    const result = service.calculate(
      input({
        evidence: [
          bullish,
          bearish,
        ],
      }),
    );

    expect(result.evidenceCount).toBe(2);
  });
});
