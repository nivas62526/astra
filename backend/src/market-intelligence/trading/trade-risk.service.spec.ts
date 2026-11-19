import { TradeRiskService } from './trade-risk.service';

describe('TradeRiskService', () => {
  let service: TradeRiskService;

  const baseInput = {
    side: 'LONG' as const,
    entryPrice: 100,
    stopPrice: 98,
    targetPrice: 105,
    quantity: 10,
    confidence: 0.7,
    executionMode: 'PAPER' as const,
  };

  const baseContext = {
    latestClose: 100,
    trendDirection: 'UP' as const,
    dataQualityValid: true,
    dataQualityScore: 100,
    dataAgeMinutes: 2,
    marketOpen: true,
    duplicateExists: false,
  };

  beforeEach(() => {
    service = new TradeRiskService({
      get: jest.fn((_key: string, fallback: unknown) => fallback),
    } as never);
  });

  it('validates a bounded, trend-aligned proposal', () => {
    const decision = service.evaluate(baseInput, baseContext);

    expect(decision.status).toBe('VALIDATED');
    expect(decision.blockingReasons).toEqual([]);
    expect(decision.maxLoss).toBe(20);
    expect(decision.rewardRiskRatio).toBe(2.5);
    expect(decision.executionEnabled).toBe(false);
    expect(decision.executionMode).toBe('PAPER');
  });

  it('rejects a proposal whose stop and target are on the wrong side', () => {
    const decision = service.evaluate(
      { ...baseInput, stopPrice: 101, targetPrice: 103 },
      baseContext,
    );

    expect(decision.status).toBe('REJECTED');
    expect(decision.blockingReasons.join(' ')).toContain(
      'stop < entry < target',
    );
  });

  it('rejects a proposal that exceeds the per-trade maximum loss', () => {
    const decision = service.evaluate(
      { ...baseInput, stopPrice: 90, quantity: 1_000, targetPrice: 120 },
      baseContext,
    );

    expect(decision.status).toBe('REJECTED');
    expect(decision.blockingReasons.join(' ')).toContain('exceeds');
  });

  it('rejects FRIDAY trend disagreement', () => {
    const decision = service.evaluate(
      { ...baseInput, side: 'SHORT', stopPrice: 102, targetPrice: 95 },
      { ...baseContext, trendDirection: 'UP' },
    );

    expect(decision.status).toBe('REJECTED');
    expect(decision.blockingReasons.join(' ')).toContain('FRIDAY validation');
  });

  it('blocks all live broker execution regardless of other checks', () => {
    const decision = service.evaluate(
      { ...baseInput, executionMode: 'LIVE' },
      baseContext,
    );

    expect(decision.status).toBe('REJECTED');
    expect(decision.blockingReasons.join(' ')).toContain(
      'Live broker execution is disabled',
    );
  });

  it('rejects stale data and duplicate proposals', () => {
    const decision = service.evaluate(baseInput, {
      ...baseContext,
      dataAgeMinutes: 60,
      duplicateExists: true,
    });

    expect(decision.status).toBe('REJECTED');
    expect(decision.blockingReasons.join(' ')).toContain('age 60');
    expect(decision.blockingReasons.join(' ')).toContain('matching proposal');
  });
});
