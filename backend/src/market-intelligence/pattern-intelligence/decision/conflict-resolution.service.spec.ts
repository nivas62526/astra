import { EvidenceSignal } from './decision-model.types';
import { ConflictResolutionService } from './conflict-resolution.service';

describe('006E-D Conflict Resolution', () => {
  const service = new ConflictResolutionService();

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

  it('should return no contradiction when only bullish evidence exists', () => {
    const result = service.resolve([bullish]);

    expect(result).toHaveLength(0);
  });

  it('should return no contradiction when only bearish evidence exists', () => {
    const result = service.resolve([bearish]);

    expect(result).toHaveLength(0);
  });

  it('should detect contradiction when bullish and bearish evidence coexist', () => {
    const result = service.resolve([
      bullish,
      bearish,
    ]);

    expect(result).toHaveLength(1);
  });

  it('should preserve both bullish and bearish evidence IDs', () => {
    const result = service.resolve([
      bullish,
      bearish,
    ]);

    expect(result[0].bullishEvidenceIds).toEqual([
      'bullish-001',
    ]);

    expect(result[0].bearishEvidenceIds).toEqual([
      'bearish-001',
    ]);
  });

  it('should produce extreme severity for balanced strong opposing evidence', () => {
    const result = service.resolve([
      bullish,
      bearish,
    ]);

    expect(result[0].severity).toBeCloseTo(1);
  });

  it('should produce lower severity when opposing evidence is highly unbalanced', () => {
    const weakBearish: EvidenceSignal = {
      ...bearish,
      id: 'bearish-weak',
      strength: 0.1,
      confidence: 0.2,
    };

    const result = service.resolve([
      bullish,
      weakBearish,
    ]);

    expect(result[0].severity).toBeLessThan(0.5);
  });

  it('should preserve multiple opposing signals', () => {
    const bullishTwo: EvidenceSignal = {
      ...bullish,
      id: 'bullish-002',
      source: 'market.structure',
    };

    const bearishTwo: EvidenceSignal = {
      ...bearish,
      id: 'bearish-002',
      source: 'historical.pattern',
    };

    const result = service.resolve([
      bullish,
      bullishTwo,
      bearish,
      bearishTwo,
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].bullishEvidenceIds).toHaveLength(2);
    expect(result[0].bearishEvidenceIds).toHaveLength(2);
  });

  it('should ignore neutral evidence when determining directional contradiction', () => {
    const neutral: EvidenceSignal = {
      ...bullish,
      id: 'neutral-001',
      direction: 'NEUTRAL',
    };

    const result = service.resolve([
      bullish,
      neutral,
    ]);

    expect(result).toHaveLength(0);
  });

  it('should ignore UNKNOWN evidence when determining directional contradiction', () => {
    const unknown: EvidenceSignal = {
      ...bullish,
      id: 'unknown-001',
      direction: 'UNKNOWN',
    };

    const result = service.resolve([
      bullish,
      unknown,
    ]);

    expect(result).toHaveLength(0);
  });

  it('should generate an explanation for the contradiction', () => {
    const result = service.resolve([
      bullish,
      bearish,
    ]);

    expect(result[0].explanation).toContain(
      'contradiction',
    );

    expect(result[0].explanation).toContain(
      'bullish',
    );

    expect(result[0].explanation).toContain(
      'bearish',
    );
  });

  it('should produce deterministic contradiction IDs', () => {
    const first = service.resolve([
      bullish,
      bearish,
    ]);

    const second = service.resolve([
      bearish,
      bullish,
    ]);

    expect(first[0].id).toBe(
      second[0].id,
    );
  });
});
