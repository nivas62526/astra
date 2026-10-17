import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AutomationPage } from './automation';

describe('AutomationPage', () => {
  let component: AutomationPage;
  let fixture: ComponentFixture<AutomationPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AutomationPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AutomationPage);
    component = fixture.componentInstance;
    await fixture.whenStable();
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

  it('should expose all six action types', () => {
    expect(component.actionTypes).toHaveLength(6);
    expect(component.actionTypes).toContain('OPEN_APPLICATION');
    expect(component.actionTypes).toContain('CUSTOM');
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
