import {
  DECISION_MODEL_CONTRACT_VERSION,
  DECISION_MODEL_SCHEMA_VERSION,
  AstraDecision,
  DecisionDirection,
  DecisionState,
} from './decision-model.types';

describe('006E-A Decision Model Contract', () => {
  it('should expose stable contract versions', () => {
    expect(DECISION_MODEL_CONTRACT_VERSION).toBe('006E-1.0');
    expect(DECISION_MODEL_SCHEMA_VERSION).toBe('006E-SCHEMA-1');
  });

  it('should expose only valid decision states', () => {
    const states: DecisionState[] = [
      'INSUFFICIENT_EVIDENCE',
      'CONFLICTED',
      'NEUTRAL',
      'BULLISH',
      'BEARISH',
      'HIGH_CONVICTION_BULLISH',
      'HIGH_CONVICTION_BEARISH',
    ];

    expect(states).toHaveLength(7);
    expect(new Set(states).size).toBe(states.length);
  });

  it('should expose valid directions', () => {
    const directions: DecisionDirection[] = [
      'BULLISH',
      'BEARISH',
      'NEUTRAL',
      'UNKNOWN',
    ];

    expect(directions).toHaveLength(4);
  });

  it('should preserve the distinction between confidence and strength', () => {
    const decision: AstraDecision = {
      contractVersion: DECISION_MODEL_CONTRACT_VERSION,
      schemaVersion: DECISION_MODEL_SCHEMA_VERSION,

      decisionState: 'CONFLICTED',
      direction: 'NEUTRAL',
      strength: 'STRONG',
      confidence: 0.62,

      evidence: [],
      contradictions: [],
      scenarios: [],

      risk: {
        level: 'HIGH',
        score: 0.8,
        factors: ['Conflicting signals'],
        highVolatility: true,
        lowLiquidity: false,
        conflictingSignals: true,
        insufficientHistory: false,
        staleData: false,
        missingFeatures: false,
        regimeTransition: false,
        eventRisk: false,
      },

      uncertainty: {
        level: 'HIGH',
        score: 0.72,
        factors: ['Conflicting directional evidence'],
      },

      keyLevels: {
        support: [],
        resistance: [],
        invalidation: null,
        confirmation: null,
      },

      provenance: {
        modelVersion: DECISION_MODEL_CONTRACT_VERSION,
        contractVersion: DECISION_MODEL_CONTRACT_VERSION,
        observationId: null,
        patternSnapshotVersion: null,
        featureVectorVersion: null,
        historicalMemoryVersion: null,
        generatedAt: '2026-01-01T00:00:00.000Z',
        sourceSystems: [],
      },
    };

    expect(decision.strength).toBe('STRONG');
    expect(decision.confidence).toBe(0.62);
    expect(decision.risk.level).toBe('HIGH');
    expect(decision.uncertainty.level).toBe('HIGH');
  });

  it('should preserve contradictions instead of collapsing them', () => {
    const contradiction = {
      id: 'conflict-001',
      bullishEvidenceIds: ['technical-001'],
      bearishEvidenceIds: ['pattern-001'],
      severity: 0.9,
      explanation:
        'Technical evidence is bullish while pattern evidence is bearish.',
    };

    expect(contradiction.bullishEvidenceIds).toContain('technical-001');
    expect(contradiction.bearishEvidenceIds).toContain('pattern-001');
    expect(contradiction.severity).toBeGreaterThan(0);
  });

  it('should keep scenario likelihood separate from guaranteed prediction', () => {
    const scenario = {
      id: 'scenario-bullish',
      direction: 'BULLISH' as DecisionDirection,
      likelihood: 0.7,
      trigger: 'Resistance breakout',
      confirmation: 'Breakout holds above resistance',
      targetZone: 'Next resistance zone',
      invalidation: 'Breakout failure',
      supportingEvidenceIds: [],
      conflictingEvidenceIds: [],
    };

    expect(scenario.likelihood).toBeGreaterThanOrEqual(0);
    expect(scenario.likelihood).toBeLessThanOrEqual(1);
    expect(scenario.direction).toBe('BULLISH');
  });
});
