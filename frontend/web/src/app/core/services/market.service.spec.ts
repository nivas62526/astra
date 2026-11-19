import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';

import { MarketService } from './market.service';

describe('MarketService', () => {
  let service: MarketService;
  let http: HttpTestingController;

  beforeEach(() => {
    window.__ASTRA_RUNTIME_CONFIG__ = {
      apiBaseUrl: 'https://astra.test/api/v1',
      userUeid: 'USR-TEST-001',
    };
    window.localStorage.removeItem('astra.sessionToken');

    TestBed.configureTestingModule({
      providers: [
        MarketService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(MarketService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    window.__ASTRA_RUNTIME_CONFIG__ = undefined;
    window.localStorage.removeItem('astra.sessionToken');
  });

  it('requests a snapshot with the development identity header', () => {
    let result: unknown;
    service
      .getSnapshot({
        symbol: 'NIFTY',
        exchange: 'NSE',
        assetType: 'INDEX',
        interval: '1D',
        limit: 30,
      })
      .subscribe((value) => (result = value));

    const request = http.expectOne(
      (req) =>
        req.url === 'https://astra.test/api/v1/market/snapshot' &&
        req.method === 'GET',
    );

    expect(request.request.headers.get('x-astra-user-ueid')).toBe(
      'USR-TEST-001',
    );
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.params.get('symbol')).toBe('NIFTY');
    expect(request.request.params.get('interval')).toBe('1D');
    expect(request.request.params.get('limit')).toBe('30');

    request.flush({
      success: true,
      data: {
        snapshot: {
          instrument: {
            symbol: 'NIFTY',
            exchange: 'NSE',
            assetType: 'INDEX',
            currency: 'INR',
          },
          interval: '1D',
          candles: [],
          source: 'synthetic-fixture-v1',
          fetchedAt: '2026-11-19T10:00:00.000Z',
        },
        quality: { valid: true, score: 100, issues: [] },
        dataSourceMode: 'SYNTHETIC_FIXTURE',
        liveFeedConfigured: false,
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        dataSourceMode: 'SYNTHETIC_FIXTURE',
        liveFeedConfigured: false,
      }),
    );
  });

  it('prefers a bearer session token over the development header', () => {
    window.localStorage.setItem('astra.sessionToken', 'ast_session-token');

    service.getInstruments().subscribe();

    const request = http.expectOne(
      'https://astra.test/api/v1/market/instruments',
    );

    expect(request.request.headers.get('Authorization')).toBe(
      'Bearer ast_session-token',
    );
    expect(request.request.headers.has('x-astra-user-ueid')).toBe(false);

    request.flush({ success: true, data: { instruments: [] } });
  });

  it('surfaces the backend error message and never returns the raw envelope', () => {
    let message = '';
    service.listProposals().subscribe({
      error: (error: Error) => (message = error.message),
    });

    const request = http.expectOne(
      'https://astra.test/api/v1/market/proposals',
    );
    request.flush(
      { success: false, message: 'Identity lacks trade:READ permission.' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(message).toBe('Identity lacks trade:READ permission.');
  });
});
