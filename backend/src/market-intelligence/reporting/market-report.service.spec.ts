import { MarketReportService } from './market-report.service';

describe('MarketReportService', () => {
  const request = (overrides: Record<string, unknown> = {}) => ({
    requestId: 'report-test',
    instrument: { exchange: 'NSE', symbol: 'TEST' },
    asOf: '2026-10-11T10:00:00.000Z',
    evidenceFusion: {
      version: 'EFE-1.0',
      provenance: {
        requestId: 'report-test',
        asOf: '2026-10-11T10:00:00.000Z',
      },
      unresolvedConflicts: [],
      limitations: [],
    },
    riskIntelligence: {
      version: 'RIE-2.0',
      assessmentId: 'risk:1',
      requestId: 'report-test',
      asOf: '2026-10-11T10:00:00.000Z',
      status: 'ACCEPTABLE_WITHIN_POLICY',
      hardRiskFlags: [],
    },
    scenarioIntelligence: {
      version: 'SIE-1.0',
      scenarioSetId: 'scenario:1',
      requestId: 'report-test',
      asOf: '2026-10-11T10:00:00.000Z',
    },
    confidenceCalibration: {
      version: 'CCE-1.0',
      assessmentId: 'confidence:1',
      requestId: 'report-test',
      asOf: '2026-10-11T10:00:00.000Z',
      status: 'AVAILABLE',
      limitations: [],
    },
    explanation: {
      version: 'AERE-1.0',
      explanationId: 'explanation:1',
      requestId: 'report-test',
      asOf: '2026-10-11T10:00:00.000Z',
      status: 'COMPLETE',
      limitations: [],
    },
    ...overrides,
  });

  it('assembles an idempotent, versioned consistent report', () => {
    const service = new MarketReportService();
    const first = service.assemble(request() as never);
    expect(first.status).toBe('COMPLETE');
    expect(service.assemble(request() as never)).toBe(first);
  });

  it('blocks incompatible request versions rather than mixing snapshots', () => {
    const result = new MarketReportService().assemble(
      request({
        explanation: {
          version: 'AERE-1.0',
          explanationId: 'late',
          requestId: 'different',
          asOf: '2026-10-11T10:00:00.000Z',
          status: 'COMPLETE',
          limitations: [],
        },
      }) as never,
    );
    expect(result.status).toBe('BLOCKED');
    expect(result.completeness.failedStages).toContain(
      'CONSISTENCY_VALIDATION',
    );
  });
});
