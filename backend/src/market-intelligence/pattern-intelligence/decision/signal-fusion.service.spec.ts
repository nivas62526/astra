import { EvidenceSignal } from './decision-model.types';
import { SignalFusionService } from './signal-fusion.service';

describe('006E-C Signal Fusion', () => {
  const service = new SignalFusionService();

  const bullishEvidence: EvidenceSignal = {
    id: 'bullish-001',
    source: 'technical.rsi',
    category: 'TECHNICAL',
    direction: 'BULLISH',
    strength: 0.8,
    confidence: 0.9,
    reliability: 0.9,
    dataQuality: 1,
    timestamp: '2026-10-04T10:00:00.000Z',
    timeframe: '15m',
    provenance: '006E-B',
  };

  const bearishEvidence: EvidenceSignal = {
    id: 'bearish-001',
    source: 'pattern.reversal',
    category: 'PATTERN',
    direction: 'BEARISH',
    strength: 0.6,
    confidence: 0.8,
    reliability: 0.9,
    dataQuality: 1,
    timestamp: '2026-10-04T10:00:00.000Z',
    timeframe: '15m',
    provenance: '006E-B',
  };

  it('should return UNKNOWN when there is no evidence', () => {
    const result = service.fuse([]);

    expect(result.direction).toBe('UNKNOWN');
    expect(result.bullishScore).toBe(0);
    expect(result.bearishScore).toBe(0);
    expect(result.totalEvidenceWeight).toBe(0);
    expect(result.directionalStrength).toBe(0);
  });

  it('should produce a bullish fusion from bullish evidence', () => {
    const result = service.fuse([bullishEvidence]);

    expect(result.direction).toBe('BULLISH');

    expect(result.bullishScore).toBeCloseTo(
      0.8 * 0.9 * 0.9,
    );

    expect(result.bearishScore).toBe(0);
    expect(result.netScore).toBeGreaterThan(0);
    expect(result.directionalStrength).toBe(1);
  });

  it('should produce a bearish fusion from bearish evidence', () => {
    const result = service.fuse([bearishEvidence]);

    expect(result.direction).toBe('BEARISH');

    expect(result.bearishScore).toBeCloseTo(
      0.6 * 0.8 * 0.9,
    );

    expect(result.bullishScore).toBe(0);
    expect(result.netScore).toBeLessThan(0);
    expect(result.directionalStrength).toBe(1);
  });

  it('should preserve both bullish and bearish evidence during conflict', () => {
    const result = service.fuse([
      bullishEvidence,
      bearishEvidence,
    ]);

    expect(result.evidenceCount).toBe(2);
    expect(result.contributions).toHaveLength(2);

    expect(result.bullishScore).toBeGreaterThan(0);
    expect(result.bearishScore).toBeGreaterThan(0);

    expect(result.contributions[0].direction).toBe(
      'BULLISH',
    );

    expect(result.contributions[1].direction).toBe(
      'BEARISH',
    );
  });

  it('should resolve equal opposing evidence as neutral', () => {
    const equalBearish: EvidenceSignal = {
      ...bullishEvidence,
      id: 'bearish-equal',
      direction: 'BEARISH',
    };

    const result = service.fuse([
      bullishEvidence,
      equalBearish,
    ]);

    expect(result.bullishScore).toBeCloseTo(
      result.bearishScore,
    );

    expect(result.netScore).toBeCloseTo(0);
    expect(result.direction).toBe('NEUTRAL');
  });

  it('should ignore UNKNOWN direction without inventing a direction', () => {
    const unknownEvidence: EvidenceSignal = {
      ...bullishEvidence,
      id: 'unknown-001',
      direction: 'UNKNOWN',
    };

    const result = service.fuse([unknownEvidence]);

    expect(result.direction).toBe('UNKNOWN');
    expect(result.bullishScore).toBe(0);
    expect(result.bearishScore).toBe(0);
  });

  it('should include neutral evidence in total evidence weight', () => {
    const neutralEvidence: EvidenceSignal = {
      ...bullishEvidence,
      id: 'neutral-001',
      direction: 'NEUTRAL',
    };

    const result = service.fuse([neutralEvidence]);

    expect(result.direction).toBe('NEUTRAL');
    expect(result.neutralScore).toBeGreaterThan(0);
    expect(result.totalEvidenceWeight).toBe(
      result.neutralScore,
    );
  });

  it('should reduce contribution when confidence or quality is low', () => {
    const weakQualityEvidence: EvidenceSignal = {
      ...bullishEvidence,
      id: 'low-quality-001',
      confidence: 0.2,
      dataQuality: 0.2,
    };

    const result = service.fuse([
      bullishEvidence,
      weakQualityEvidence,
    ]);

    expect(
      result.contributions[1].effectiveWeight,
    ).toBeLessThan(
      result.contributions[0].effectiveWeight,
    );
  });

  it('should calculate directional strength from net evidence', () => {
    const result = service.fuse([
      bullishEvidence,
      bearishEvidence,
    ]);

    expect(result.directionalStrength).toBeGreaterThanOrEqual(
      0,
    );

    expect(result.directionalStrength).toBeLessThanOrEqual(
      1,
    );
  });

  it('should preserve evidence identity in fusion contributions', () => {
    const result = service.fuse([
      bullishEvidence,
      bearishEvidence,
    ]);

    expect(result.contributions.map(
      (item) => item.evidenceId,
    )).toEqual([
      'bullish-001',
      'bearish-001',
    ]);
  });
});