import { EvidenceNormalizer } from './evidence-normalizer';
import { RawEvidenceInput } from './evidence-normalization.types';

describe('006E-B Evidence Normalizer', () => {
  const normalizer = new EvidenceNormalizer();

  const baseEvidence: RawEvidenceInput = {
    id: 'technical-rsi-001',
    source: 'technical.rsi',
    category: 'TECHNICAL',
    direction: 'BULLISH',
    strength: 0.82,
    confidence: 0.91,
    reliability: 0.88,
    dataQuality: 0.97,
    timestamp: '2026-10-04T10:00:00.000Z',
    timeframe: '15m',
    provenance: '006B-pattern-snapshot',
  };

  it('should preserve valid evidence without changing canonical values', () => {
    const result = normalizer.normalize(baseEvidence);

    expect(result.normalized).toBe(true);
    expect(result.issues).toEqual([]);

    expect(result.evidence).toEqual({
      ...baseEvidence,
    });
  });

  it('should clamp values above 1', () => {
    const result = normalizer.normalize({
      ...baseEvidence,
      strength: 1.8,
      confidence: 2,
      reliability: 1.4,
      dataQuality: 5,
    });

    expect(result.normalized).toBe(false);

    expect(result.evidence.strength).toBe(1);
    expect(result.evidence.confidence).toBe(1);
    expect(result.evidence.reliability).toBe(1);
    expect(result.evidence.dataQuality).toBe(1);

    expect(result.issues).toEqual([
      'strength:CLAMPED_HIGH',
      'confidence:CLAMPED_HIGH',
      'reliability:CLAMPED_HIGH',
      'dataQuality:CLAMPED_HIGH',
    ]);
  });

  it('should clamp negative values to zero', () => {
    const result = normalizer.normalize({
      ...baseEvidence,
      strength: -0.4,
      confidence: -1,
      reliability: -0.2,
      dataQuality: -10,
    });

    expect(result.normalized).toBe(false);

    expect(result.evidence.strength).toBe(0);
    expect(result.evidence.confidence).toBe(0);
    expect(result.evidence.reliability).toBe(0);
    expect(result.evidence.dataQuality).toBe(0);
  });

  it('should convert non-finite numeric values to zero', () => {
    const result = normalizer.normalize({
      ...baseEvidence,
      strength: Number.NaN,
      confidence: Number.POSITIVE_INFINITY,
      reliability: Number.NEGATIVE_INFINITY,
      dataQuality: Number.NaN,
    });

    expect(result.normalized).toBe(false);

    expect(result.evidence.strength).toBe(0);
    expect(result.evidence.confidence).toBe(0);
    expect(result.evidence.reliability).toBe(0);
    expect(result.evidence.dataQuality).toBe(0);

    expect(result.issues).toEqual([
      'strength:NON_FINITE',
      'confidence:NON_FINITE',
      'reliability:NON_FINITE',
      'dataQuality:NON_FINITE',
    ]);
  });

  it('should preserve direction and evidence category', () => {
    const result = normalizer.normalize({
      ...baseEvidence,
      direction: 'BEARISH',
      category: 'PATTERN',
    });

    expect(result.evidence.direction).toBe('BEARISH');
    expect(result.evidence.category).toBe('PATTERN');
  });

  it('should preserve provenance and timeframe', () => {
    const result = normalizer.normalize(baseEvidence);

    expect(result.evidence.source).toBe('technical.rsi');
    expect(result.evidence.timestamp).toBe(
      '2026-10-04T10:00:00.000Z',
    );
    expect(result.evidence.timeframe).toBe('15m');
    expect(result.evidence.provenance).toBe(
      '006B-pattern-snapshot',
    );
  });

  it('should normalize multiple evidence signals independently', () => {
    const results = normalizer.normalizeMany([
      baseEvidence,
      {
        ...baseEvidence,
        id: 'pattern-001',
        source: 'pattern.engulfing',
        category: 'PATTERN',
        direction: 'BEARISH',
        strength: 0.65,
      },
    ]);

    expect(results).toHaveLength(2);

    expect(results[0].evidence.id).toBe(
      'technical-rsi-001',
    );

    expect(results[1].evidence.id).toBe(
      'pattern-001',
    );

    expect(results[1].evidence.direction).toBe(
      'BEARISH',
    );
  });

  it('should not collapse evidence into a single decision', () => {
    const results = normalizer.normalizeMany([
      baseEvidence,
      {
        ...baseEvidence,
        id: 'bearish-pattern-001',
        category: 'PATTERN',
        direction: 'BEARISH',
        strength: 0.9,
      },
    ]);

    expect(results).toHaveLength(2);

    expect(results[0].evidence.direction).toBe(
      'BULLISH',
    );

    expect(results[1].evidence.direction).toBe(
      'BEARISH',
    );
  });
});