import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { Market } from './market';
import { MarketService } from '../../core/services/market.service';

const instrument = {
  symbol: 'NIFTY',
  exchange: 'NSE',
  assetType: 'INDEX',
  currency: 'INR',
};

const candles = Array.from({ length: 5 }, (_, index) => ({
  timestamp: `2026-11-19T09:1${index}:00.000Z`,
  open: 23_990 + index * 10,
  high: 24_020 + index * 10,
  low: 23_980 + index * 10,
  close: 24_000 + index * 10,
  volume: 1_000,
}));

describe('Market page', () => {
  beforeEach(() => {
    const marketService = {
      getInstruments: () =>
        of({
          dataSourceMode: 'SYNTHETIC_FIXTURE',
          liveFeedConfigured: false,
          provider: 'synthetic-fixture-v1',
          instruments: [instrument],
          intervals: ['1D', '1H'],
          assetTypes: ['INDEX'],
          limitation: 'Synthetic fixtures only.',
        }),
      getFeedStatus: () =>
        of({
          dataSourceMode: 'SYNTHETIC_FIXTURE',
          liveFeedConfigured: false,
          registeredProviders: ['synthetic-fixture-v1'],
          provider: 'synthetic-fixture-v1',
          limitation: 'Synthetic fixtures only.',
        }),
      getSnapshot: () =>
        of({
          snapshot: {
            instrument,
            interval: '1D',
            candles,
            source: 'synthetic-fixture-v1',
            fetchedAt: '2026-11-19T10:00:00.000Z',
          },
          quality: { valid: true, score: 100, issues: [] },
          dataSourceMode: 'SYNTHETIC_FIXTURE',
          liveFeedConfigured: false,
        }),
      analyze: () =>
        of({
          dataSourceMode: 'SYNTHETIC_FIXTURE',
          liveFeedConfigured: false,
          result: {
            contractVersion: 'MIS-ORCHESTRATION-1.0',
            orchestrationId: 'orch-1',
            generatedAt: '2026-11-19T10:00:01.000Z',
            status: 'SUCCESS',
            instrument,
            interval: '1D',
            snapshot: null,
            normalizedDataQuality: null,
            marketRegime: null,
            riskIntelligence: null,
            confidenceCalibration: null,
            explanation: null,
            marketReport: null,
            stages: [
              {
                stage: 'DATA_ACQUISITION',
                status: 'SUCCESS',
                latencyMs: 2,
                message: null,
              },
            ],
            errors: [],
            latencyMs: 20,
          },
        }),
      getRiskPolicy: () =>
        of({
          version: 'TRADE-RISK-1.0',
          maxRiskPerTradeInr: 5_000,
          maxQuantity: 1_000,
          minConfidence: 0.55,
          minRewardRiskRatio: 1.5,
          maxDataAgeMinutes: 15,
          duplicateWindowMinutes: 10,
          marketHoursIst: '09:15-15:30',
          liveExecutionEnabled: false,
          liveExecutionBlockedReason: 'Live execution disabled.',
        }),
      listProposals: () => of([]),
      createProposal: () => of({}),
    };

    TestBed.configureTestingModule({
      imports: [Market],
      providers: [{ provide: MarketService, useValue: marketService }],
    });
  });

  it('renders the synthetic fixture disclosure instead of claiming a live feed', () => {
    const fixture = TestBed.createComponent(Market);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('SYNTHETIC FIXTURE');
    expect(text).toContain('Live feed configured: no');
    expect(text).toContain('Synthetic fixtures only.');
  }, 20_000);

  it('renders the loaded close price and data quality', () => {
    const fixture = TestBed.createComponent(Market);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('24,040.00');
    expect(text).toContain('23,980.00 – 24,060.00');
    expect(text).toContain('120-bar window');
  }, 20_000);

  it('never offers an enabled live execution path', () => {
    const fixture = TestBed.createComponent(Market);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('PAPER only');
    expect(text).toContain('LIVE (will be rejected)');
    expect(text).toContain('BLOCKED');
  }, 20_000);
});
