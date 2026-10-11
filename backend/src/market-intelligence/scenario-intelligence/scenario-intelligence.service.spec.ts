import { ScenarioIntelligenceService } from './scenario-intelligence.service';

describe('ScenarioIntelligenceService', () => {
  const instrument = {
    symbol: 'TEST',
    exchange: 'NSE',
    assetType: 'EQUITY' as const,
    currency: 'INR',
  };
  const evidence = (
    id: string,
    direction: 'BULLISH' | 'BEARISH',
    availableAt = '2026-10-11T10:00:00.000Z',
  ) => ({
    signal: {
      id,
      direction,
      source: 'test',
      category: 'TECHNICAL',
      strength: 0.8,
      confidence: 0.8,
      reliability: 0.8,
      dataQuality: 1,
      timestamp: availableAt,
      timeframe: '1D',
      provenance: 'test',
    },
    sourceFamily: 'TECHNICAL',
    dependencyIds: [],
    availableAt,
    freshness: 1,
    sourceReference: `source:${id}`,
  });
  const request = (overrides: Record<string, unknown> = {}) => ({
    requestId: 'scenario-test',
    instrument,
    asOf: '2026-10-11T10:00:00.000Z',
    regime: {
      trend: 'BULLISH',
      volatility: 'NORMAL',
      regime: 'BULLISH_TREND',
      confidence: 0.7,
    },
    technical: null,
    knowledgeContext: null,
    historicalSimilarity: null,
    liquidityStructure: null,
    evidenceFusion: {
      status: 'SUCCESS',
      assessment: 'BULLISH_LEAN',
      evidence: [evidence('bull', 'BULLISH'), evidence('bear', 'BEARISH')],
      limitations: [],
      version: 'EFE-1.0',
    },
    riskIntelligence: {
      assessmentId: 'risk-1',
      status: 'ACCEPTABLE_WITHIN_POLICY',
      unknownFactors: [],
      scenarioConstraints: [],
    },
    ...overrides,
  });

  it('keeps opposing evidence and produces all required conditional families', () => {
    const result = new ScenarioIntelligenceService().assess(request() as never);
    expect(result.availability).toBe('AVAILABLE');
    expect(result.scenarios.map((scenario) => scenario.family)).toEqual([
      'UPSIDE',
      'RANGE_BOUND',
      'DOWNSIDE',
      'ADVERSE_SHOCK',
    ]);
    expect(
      result.scenarios
        .find((scenario) => scenario.family === 'UPSIDE')
        ?.opposingEvidence.map((item) => item.evidenceId),
    ).toContain('bear');
    expect(
      result.scenarios.every(
        (scenario) =>
          scenario.probability === null && scenario.expectedOutcome === null,
      ),
    ).toBe(true);
  });

  it('does not manufacture an edge when evidence is absent', () => {
    const result = new ScenarioIntelligenceService().assess(
      request({
        evidenceFusion: {
          status: 'DEGRADED',
          assessment: 'INSUFFICIENT_EVIDENCE',
          evidence: [],
          limitations: [],
        },
      }) as never,
    );
    expect(result.availability).toBe('UNAVAILABLE');
    expect(
      result.scenarios.every(
        (scenario) => scenario.status === 'INSUFFICIENT_EVIDENCE',
      ),
    ).toBe(true);
  });

  it('carries severe risk into a mandatory active adverse scenario and restrains upside', () => {
    const result = new ScenarioIntelligenceService().assess(
      request({
        riskIntelligence: {
          assessmentId: 'risk-severe',
          status: 'SEVERE',
          unknownFactors: [],
          scenarioConstraints: ['NO_UNCONSTRAINED_UPSIDE'],
        },
      }) as never,
    );
    expect(
      result.scenarios.find((scenario) => scenario.family === 'ADVERSE_SHOCK')
        ?.status,
    ).toBe('ACTIVE');
    expect(
      result.scenarios.find((scenario) => scenario.family === 'UPSIDE'),
    ).toMatchObject({
      status: 'CONDITIONAL',
      riskConstraintIds: ['NO_UNCONSTRAINED_UPSIDE'],
    });
  });

  it('excludes future evidence from a point-in-time scenario', () => {
    const result = new ScenarioIntelligenceService().assess(
      request({
        evidenceFusion: {
          status: 'SUCCESS',
          assessment: 'BULLISH_LEAN',
          evidence: [evidence('future', 'BULLISH', '2026-10-11T10:01:00.000Z')],
          limitations: [],
        },
      }) as never,
    );
    expect(result.excludedEvidence).toEqual([
      {
        evidenceId: 'future',
        reason: 'Evidence is later than the declared scenario cutoff.',
      },
    ]);
    expect(result.availability).toBe('UNAVAILABLE');
  });

  it('does not let an older full reassessment overwrite a newer rapid update', () => {
    const service = new ScenarioIntelligenceService();
    service.processRapid(
      request({
        requestId: 'rapid',
        asOf: '2026-10-11T10:05:00.000Z',
        eventId: 'risk-new',
      }) as never,
    );
    const result = service.assess(
      request({
        requestId: 'old-full',
        asOf: '2026-10-11T10:00:00.000Z',
        eventId: 'risk-old',
      }) as never,
    );
    expect(result).toMatchObject({
      requestId: 'rapid',
      superseded: true,
      supersededByEventId: 'risk-old',
    });
  });
});
