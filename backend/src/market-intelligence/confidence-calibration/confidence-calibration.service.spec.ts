import { ConfidenceCalibrationService } from './confidence-calibration.service';

describe('ConfidenceCalibrationService', () => {
  const request = (overrides: Record<string, unknown> = {}) => ({
    requestId: 'confidence-test',
    instrumentId: 'NSE:TEST',
    asOf: '2026-10-11T10:00:00.000Z',
    regime: { confidence: 0.8 },
    knowledgeContext: { availability: 'AVAILABLE', evidence: [], warnings: [] },
    evidenceFusion: {
      status: 'SUCCESS',
      assessment: 'BULLISH_LEAN',
      provenance: { sourceReferences: ['fusion:1'] },
      unresolvedConflicts: [],
    },
    riskIntelligence: {
      completeness: 'FULL',
      status: 'ACCEPTABLE_WITHIN_POLICY',
      unknownFactors: [],
      provenance: ['risk:1'],
    },
    scenarioIntelligence: {
      availability: 'AVAILABLE',
      scenarios: [{ scenarioId: 'scenario:1' }],
      limitations: [],
    },
    ...overrides,
  });

  it('keeps confidence claim-specific and withholds probabilities without calibration evidence', () => {
    const result = new ConfidenceCalibrationService().assess(
      request() as never,
    );
    expect(result.calibrationStatus).toBe('NOT_CALIBRATED');
    expect(result.claims).toHaveLength(5);
    expect(
      result.claims.every(
        (claim) =>
          claim.probability === null &&
          claim.calibrationStatus === 'NOT_CALIBRATED',
      ),
    ).toBe(true);
  });

  it('does not convert absent inputs into false confidence', () => {
    const result = new ConfidenceCalibrationService().assess(
      request({
        regime: null,
        knowledgeContext: null,
        evidenceFusion: null,
        riskIntelligence: null,
        scenarioIntelligence: null,
      }) as never,
    );
    expect(result.status).toBe('UNAVAILABLE');
    expect(
      result.claims.every((claim) => claim.confidence === 'INSUFFICIENT'),
    ).toBe(true);
  });
});
