import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AutomationPage } from './automation';

describe('AutomationPage', () => {
  let component: AutomationPage;
  let fixture: ComponentFixture<AutomationPage>;
  let http: HttpTestingController;

  beforeEach(async () => {
    window.__ASTRA_RUNTIME_CONFIG__ = {
      apiBaseUrl: 'https://astra.test/api/v1',
      userUeid: 'USR-TEST-001',
    };
    await TestBed.configureTestingModule({
      imports: [AutomationPage],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(AutomationPage);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('https://astra.test/api/v1/automation/tasks').flush({ success: true, data: [] });
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    window.__ASTRA_RUNTIME_CONFIG__ = undefined;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should initialise with empty task list and no error', () => {
    expect(component.tasks()).toEqual([]);
    expect(component.error()).toBeNull();
  });

  it('should toggle the create form when showForm signal changes', () => {
    expect(component.showForm()).toBe(false);
    component.showForm.set(true);
    expect(component.showForm()).toBe(true);
  });

  it('should expose only implemented desktop action types', () => {
    expect(component.actionTypes).toEqual([
      'OPEN_APPLICATION',
      'CREATE_REMINDER',
      'LOCK_SCREEN',
      'TAKE_SCREENSHOT',
    ]);
  });

  it('isTerminal returns true for COMPLETED, FAILED, REJECTED, CANCELLED', () => {
    for (const s of ['COMPLETED', 'FAILED', 'REJECTED', 'CANCELLED'] as const) {
      expect(component.isTerminal({ status: s } as never)).toBe(true);
    }
  });

  it('isTerminal returns false for EXECUTING and PENDING_APPROVAL', () => {
    expect(component.isTerminal({ status: 'EXECUTING' } as never)).toBe(false);
    expect(component.isTerminal({ status: 'PENDING_APPROVAL' } as never)).toBe(false);
  });

  it('canApprove only when status is PENDING_APPROVAL', () => {
    expect(component.canApprove({ status: 'PENDING_APPROVAL' } as never)).toBe(true);
    expect(component.canApprove({ status: 'APPROVED' } as never)).toBe(false);
  });

  it('submitTask sets formError when summary is empty', () => {
    component.newTask.summary = '';
    component.submitTask();
    expect(component.formError()).toBe('A summary is required.');
  });
});
