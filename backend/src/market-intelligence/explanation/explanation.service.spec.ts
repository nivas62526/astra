import { ExplanationService } from './explanation.service';

describe('ExplanationService', () => {
  it('uses a deterministic fallback and rejects claims with no traceable sources', () => {
    const result = new ExplanationService().explain({
      requestId: 'explain-test',
      instrumentId: 'NSE:TEST',
      asOf: '2026-10-11T10:00:00.000Z',
      regime: null,
      evidenceFusion: {
        assessment: 'CONFLICTED',
        provenance: { sourceReferences: ['fusion:1'] },
        unresolvedConflicts: ['macro disagreement'],
      },
      riskIntelligence: {
        status: 'ELEVATED',
        overallLevel: 'HIGH',
        provenance: ['risk:1'],
        hardRiskFlags: [],
        unknownFactors: [],
      },
      scenarioIntelligence: {
        scenarios: [
          {
            family: 'UPSIDE',
            status: 'CONDITIONAL',
            supportingEvidence: [{ sourceReference: 'fusion:1' }],
            limitations: [],
          },
        ],
      },
      confidenceCalibration: { calibrationStatus: 'NOT_CALIBRATED' },
    } as never);
    expect(result.mode).toBe('DETERMINISTIC_FALLBACK');
    expect(
      result.claims.every((claim) => claim.sourceReferences.length > 0),
    ).toBe(true);
    expect(result.warnings).toContain(
      'Scenario probabilities are not available because calibration is not configured.',
    );
  });
});
