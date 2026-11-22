import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { AutomationService } from './automation.service';

describe('AutomationService', () => {
  let service: AutomationService;
  let http: HttpTestingController;

  beforeEach(() => {
    window.__ASTRA_RUNTIME_CONFIG__ = {
      apiBaseUrl: 'https://astra.test/api/v1',
      userUeid: 'USR-TEST-001',
    };
    TestBed.configureTestingModule({
      providers: [AutomationService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AutomationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    window.__ASTRA_RUNTIME_CONFIG__ = undefined;
  });

  it('sends the configured identity and returns the standard envelope data', () => {
    let result: { taskUeid: string; status: string } | undefined;
    service
      .createTask({ actionType: 'OPEN_APPLICATION', summary: 'Open Notepad' })
      .subscribe((value) => (result = value));

    const request = http.expectOne('https://astra.test/api/v1/automation/tasks');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('x-astra-user-ueid')).toBe('USR-TEST-001');
    request.flush({
      success: true,
      data: { taskUeid: 'ATASK-001', status: 'PENDING_APPROVAL' },
    });

    expect(result).toEqual({ taskUeid: 'ATASK-001', status: 'PENDING_APPROVAL' });
  });

  it('prefers a bearer session over the local development identity header', () => {
    window.localStorage.setItem('astra.sessionToken', 'ast_test_token');
    service
      .createTask({ actionType: 'OPEN_APPLICATION', summary: 'Open Chrome' })
      .subscribe();

    const request = http.expectOne('https://astra.test/api/v1/automation/tasks');
    expect(request.request.headers.get('Authorization')).toBe('Bearer ast_test_token');
    expect(request.request.headers.has('x-astra-user-ueid')).toBe(false);
    request.flush({
      success: true,
      data: { taskUeid: 'ATASK-002', status: 'PENDING_APPROVAL' },
    });
    window.localStorage.removeItem('astra.sessionToken');
  });
});
