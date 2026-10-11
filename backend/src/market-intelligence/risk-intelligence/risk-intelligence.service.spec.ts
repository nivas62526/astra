import { RiskIntelligenceService } from './risk-intelligence.service';

describe('RiskIntelligenceService', () => {
  const service = () => new RiskIntelligenceService();
  const instrument = {
    symbol: 'TEST',
    exchange: 'NSE',
    assetType: 'EQUITY' as const,
    currency: 'INR',
  };
  const request = (overrides: Record<string, unknown> = {}) => ({
    requestId: 'risk-test',
    instrument,
    asOf: '2026-10-11T10:00:00.000Z',
    event: {
      eventId: 'event-1',
      eventTime: '2026-10-11T10:00:00.000Z',
      kind: 'PRICE_CANDLE' as const,
      reason: 'price update',
    },
    dataQuality: { valid: true, issues: [] },
    technical: {
      analyzedAt: '2026-10-11T10:00:00.000Z',
      volatility: { zone: 'NORMAL' },
    },
    regime: null,
    evidenceFusion: {
      assessment: 'BALANCED',
      provenance: { sourceReferences: [] },
    },
    liquidityStructure: { limitations: [], structureEvents: [] },
    historicalSimilarity: { availability: 'AVAILABLE', matches: [] },
    ...overrides,
  });

  it('produces a full bounded assessment from valid upstream outputs', () => {
    const result = service().assess(request() as never);

    expect(result).toMatchObject({
      completeness: 'FULL',
      status: 'ACCEPTABLE_WITHIN_POLICY',
      overallLevel: 'LOW',
    });
    expect(result.factors).toHaveLength(7);
    expect(result.calculationLatencyMs).toBeGreaterThanOrEqual(0);
    expect(
      result.factors.every(
        (factor) =>
          factor.score === null || (factor.score >= 0 && factor.score <= 1),
      ),
    ).toBe(true);
  });

  it('lets critical invalid data bypass composite scoring and block the assessment', () => {
    const result = service().processFast(
      request({
        event: {
          eventId: 'bad-data',
          eventTime: '2026-10-11T10:00:01.000Z',
          kind: 'DATA_QUALITY',
          reason: 'invalid data',
        },
        dataQuality: { valid: false, issues: [{ code: 'INVALID_OHLC' }] },
      }) as never,
    );

    expect(result).toMatchObject({
      status: 'BLOCKED',
      overallLevel: 'UNKNOWN',
    });
    expect(result.hardRiskFlags).toContain('BLOCK:INVALID_DATA_QUALITY');
  });

  it('escalates high volatility immediately without waiting for deep reassessment', () => {
    const result = service().processFast(
      request({
        technical: {
          analyzedAt: '2026-10-11T10:00:00.000Z',
          volatility: { zone: 'HIGH' },
        },
      }) as never,
    );

    expect(result).toMatchObject({
      completeness: 'FAST_PARTIAL',
      status: 'SEVERE',
      overallLevel: 'EXTREME',
    });
    expect(result.hardRiskFlags).toContain('SEVERE:HIGH_VOLATILITY');
    expect(result.pendingFactors).toContain('DEEP_REASSESSMENT');
  });

  it('is idempotent and does not let an out-of-order event overwrite a newer severe state', () => {
    const rie = service();
    const severe = rie.processFast(
      request({
        event: {
          eventId: 'new',
          eventTime: '2026-10-11T10:01:00.000Z',
          sequence: 2,
          kind: 'PRICE_CANDLE',
          reason: 'shock',
        },
        technical: {
          analyzedAt: '2026-10-11T10:01:00.000Z',
          volatility: { zone: 'HIGH' },
        },
      }) as never,
    );
    const duplicate = rie.processFast(
      request({
        event: {
          eventId: 'new',
          eventTime: '2026-10-11T10:01:00.000Z',
          sequence: 2,
          kind: 'PRICE_CANDLE',
          reason: 'shock',
        },
        technical: {
          analyzedAt: '2026-10-11T10:01:00.000Z',
          volatility: { zone: 'HIGH' },
        },
      }) as never,
    );
    const stale = rie.processFast(
      request({
        event: {
          eventId: 'old',
          eventTime: '2026-10-11T10:00:00.000Z',
          sequence: 1,
          kind: 'PRICE_CANDLE',
          reason: 'late',
        },
      }) as never,
    );

    expect(duplicate).toBe(severe);
    expect(stale.assessmentVersion).toBe(severe.assessmentVersion);
    expect(stale.status).toBe('SEVERE');
    expect(stale.blockingReasons).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Out-of-order event was rejected'),
      ]),
    );
    expect(
      rie.processFast(
        request({
          event: {
            eventId: 'old',
            eventTime: '2026-10-11T10:00:00.000Z',
            sequence: 1,
            kind: 'PRICE_CANDLE',
            reason: 'late',
          },
        }) as never,
      ),
    ).toBe(stale);
  });

  it('records a severe-to-normal transition as a risk recovery', () => {
    const rie = service();
    rie.processFast(
      request({
        event: {
          eventId: 'severe',
          eventTime: '2026-10-11T10:00:00.000Z',
          kind: 'PRICE_CANDLE',
          reason: 'shock',
        },
        technical: {
          analyzedAt: '2026-10-11T10:00:00.000Z',
          volatility: { zone: 'HIGH' },
        },
      }) as never,
    );
    const recovered = rie.processFast(
      request({
        event: {
          eventId: 'recovered',
          eventTime: '2026-10-11T10:01:00.000Z',
          kind: 'PRICE_CANDLE',
          reason: 'volatility returned below recovery threshold',
        },
      }) as never,
    );

    expect(recovered.status).not.toBe('SEVERE');
    expect(recovered.changedFactors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          factorId: 'VOLATILITY',
          changeType: 'RISK_RECOVERED',
        }),
      ]),
    );
  });

  it('marks unavailable critical inputs as unknown instead of returning a low-risk conclusion', () => {
    const result = service().assess(request({ technical: null }) as never);

    expect(result).toMatchObject({
      status: 'INSUFFICIENT_DATA',
      overallLevel: 'UNKNOWN',
      completeness: 'DEGRADED',
    });
    expect(result.unknownFactors).toContain('VOLATILITY');
  });

  it('maintains ordered state through a burst of same-instrument fast updates', () => {
    const rie = service();
    let latest: ReturnType<RiskIntelligenceService['processFast']> | undefined;
    for (let index = 0; index < 1_000; index += 1) {
      latest = rie.processFast(
        request({
          event: {
            eventId: `burst-${index}`,
            eventTime: new Date(
              Date.parse('2026-10-11T10:00:00.000Z') + index * 1_000,
            ).toISOString(),
            sequence: index,
            kind: 'PRICE_CANDLE',
            reason: 'burst update',
          },
        }) as never,
      );
    }

    expect(latest).toMatchObject({
      assessmentVersion: 1_000,
      inputVersion: 1_000,
    });
    expect(latest?.status).toBe('ACCEPTABLE_WITHIN_POLICY');
  });
});
