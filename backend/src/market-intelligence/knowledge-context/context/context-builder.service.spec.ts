import { ContextBuilderService } from './context-builder.service';

describe('ContextBuilderService', () => {
  it('records unavailable sources and stale macro evidence in the snapshot', () => {
    const result = new ContextBuilderService().build({
      instrument: {
        symbol: 'NIFTY',
        exchange: 'NSE',
        assetType: 'INDEX',
        currency: 'INR',
      },
      analysisAt: '2026-10-11T00:00:00.000Z',
      macroIntelligence: {
        availability: 'AVAILABLE',
        evidence: [{ freshness: 'STALE' }],
      } as never,
    });
    expect(result.missingStages).toContain('NEWS_INTELLIGENCE');
    expect(result.staleStages).toContain('MACRO_INTELLIGENCE');
  });
});
