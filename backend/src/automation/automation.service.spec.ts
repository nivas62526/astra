import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkflowExecutorService } from './workflow-executor.service';

describe('WorkflowExecutorService', () => {
  let executor: WorkflowExecutorService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [WorkflowExecutorService],
    }).compile();
    executor = module.get(WorkflowExecutorService);
  });

  it('returns NO_HANDLER when no handler is registered for the action type', async () => {
    const result = await executor.execute({
      taskUeid: 'ATASK-001',
      executionUeid: 'AEXEC-001',
      actionType: 'OPEN_APPLICATION',
      parameters: {},
    });
    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('NO_HANDLER');
  });

  it('calls the registered handler and returns its result', async () => {
    executor.register('OPEN_APPLICATION', async () => ({
      success: true,
      output: { launched: 'notepad.exe' },
    }));

    const result = await executor.execute({
      taskUeid: 'ATASK-002',
      executionUeid: 'AEXEC-002',
      actionType: 'OPEN_APPLICATION',
      parameters: { app: 'notepad' },
    });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({ launched: 'notepad.exe' });
  });

  it('catches handler exceptions and returns EXECUTION_EXCEPTION without throwing', async () => {
    executor.register('SEND_MESSAGE', async () => {
      throw new Error('Network unreachable');
    });

    const result = await executor.execute({
      taskUeid: 'ATASK-003',
      executionUeid: 'AEXEC-003',
      actionType: 'SEND_MESSAGE',
      parameters: {},
    });

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('EXECUTION_EXCEPTION');
    expect(result.failureReason).toContain('Network unreachable');
  });

  it('reports registered action types correctly', () => {
    executor.register('CREATE_REMINDER', async () => ({ success: true }));
    expect(executor.isSupported('CREATE_REMINDER')).toBe(true);
    expect(executor.isSupported('TAKE_SCREENSHOT')).toBe(false);
    expect(executor.registeredTypes()).toContain('CREATE_REMINDER');
  });
});

describe('AutomationTaskService — unit (state machine logic)', () => {
  // These tests exercise the state machine rules using the service guard methods.
  // Full integration tests with DB are in automation-task.integration.spec.ts

  it('TERMINAL_STATUSES includes COMPLETED, FAILED, REJECTED, CANCELLED', () => {
    const { TERMINAL_STATUSES } = require('./automation.types');
    expect(TERMINAL_STATUSES.has('COMPLETED')).toBe(true);
    expect(TERMINAL_STATUSES.has('FAILED')).toBe(true);
    expect(TERMINAL_STATUSES.has('REJECTED')).toBe(true);
    expect(TERMINAL_STATUSES.has('CANCELLED')).toBe(true);
    expect(TERMINAL_STATUSES.has('EXECUTING')).toBe(false);
    expect(TERMINAL_STATUSES.has('PENDING_APPROVAL')).toBe(false);
  });

  it('AUTOMATION_ACTION_TYPES includes all expected action types', () => {
    const { AUTOMATION_ACTION_TYPES } = require('./automation.types');
    expect(AUTOMATION_ACTION_TYPES).toContain('OPEN_APPLICATION');
    expect(AUTOMATION_ACTION_TYPES).toContain('CREATE_REMINDER');
    expect(AUTOMATION_ACTION_TYPES).toContain('SEND_MESSAGE');
    expect(AUTOMATION_ACTION_TYPES).toContain('CUSTOM');
  });
});
