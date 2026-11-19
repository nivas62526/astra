// Prevent ESM parse errors from @nestjs/event-emitter in Jest's CJS transform
jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class EventEmitter2 {},
}));

import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AutomationTaskService } from './automation-task.service';
import { WorkflowExecutorService } from './workflow-executor.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UeidService } from '../common/ueid/ueid.service';
import { EventBusService } from '../events/event-bus.service';

// ─── Mock factories ────────────────────────────────────────────────────────────

function makeUser(
  overrides: Partial<{ status: string; deletedAt: Date | null }> = {},
) {
  return {
    id: 'USER-ID-1',
    ueid: 'USR-abc',
    status: 'ACTIVE',
    deletedAt: null,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'TASK-DB-ID-1',
    ueid: 'ATASK-001',
    userId: 'USER-ID-1',
    actorUeid: 'USR-abc',
    actionType: 'OPEN_APPLICATION',
    summary: 'Open calculator',
    parameters: {},
    status: 'PENDING_APPROVAL',
    scheduledAt: null,
    recurring: false,
    cronExpr: null,
    targetDeviceUeid: null,
    createdAt: new Date(),
    ...overrides,
  };
}

const mockPrisma = {
  user: { findUnique: jest.fn() },
  automationTask: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findUniqueOrThrow: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
  },
  automationTaskExecution: { create: jest.fn(), update: jest.fn() },
};
const mockAudit = { record: jest.fn().mockResolvedValue(undefined) };
const mockUeid = { generate: jest.fn((p: string) => `${p}-GENERATED`) };
const mockEventBus = { publish: jest.fn().mockResolvedValue(undefined) };
const mockExecutor = { execute: jest.fn() };

// ─── WorkflowExecutorService ───────────────────────────────────────────────────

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
    executor.register('OPEN_APPLICATION', async () => {
      throw new Error('Network unreachable');
    });
    const result = await executor.execute({
      taskUeid: 'ATASK-003',
      executionUeid: 'AEXEC-003',
      actionType: 'OPEN_APPLICATION',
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

// ─── AutomationTaskService — A01–A21 ──────────────────────────────────────────

describe('AutomationTaskService', () => {
  let service: AutomationTaskService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AutomationTaskService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditService, useValue: mockAudit },
        { provide: UeidService, useValue: mockUeid },
        { provide: EventBusService, useValue: mockEventBus },
        { provide: WorkflowExecutorService, useValue: mockExecutor },
      ],
    }).compile();
    service = module.get(AutomationTaskService);
  });

  // A01 — Create valid task
  describe('A01 — create valid task', () => {
    it('persists task with PENDING_APPROVAL, fires audit + event', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(makeUser());
      mockPrisma.automationTask.create.mockResolvedValue(makeTask());
      const result = await service.create('USR-abc', {
        actionType: 'OPEN_APPLICATION',
        summary: 'Open calculator',
      });
      expect(result.ueid).toBe('ATASK-001');
      expect(result.status).toBe('PENDING_APPROVAL');
      expect(mockPrisma.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'PENDING_APPROVAL',
            actionType: 'OPEN_APPLICATION',
          }),
        }),
      );
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTOMATION_TASK_CREATED' }),
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        'automation.task.created',
        expect.any(Object),
      );
    });
  });

  // A02 — Invalid parameters
  describe('A02 — create: invalid parameters', () => {
    it('A02a — unsupported actionType → BadRequestException, no DB write', async () => {
      await expect(
        service.create('USR-abc', {
          actionType: 'BLOW_UP_THE_MOON' as never,
          summary: 'x',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.automationTask.create).not.toHaveBeenCalled();
    });
    it('A02b — invalid scheduledAt → BadRequestException', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(makeUser());
      await expect(
        service.create('USR-abc', {
          actionType: 'LOCK_SCREEN',
          summary: 'x',
          scheduledAt: 'not-a-date',
        }),
      ).rejects.toThrow(BadRequestException);
    });
    it('A02c — recurring:true without cronExpr → BadRequestException', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(makeUser());
      await expect(
        service.create('USR-abc', {
          actionType: 'LOCK_SCREEN',
          summary: 'x',
          recurring: true,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // A03 — No auto-execute on creation
  describe('A03 — task always starts PENDING_APPROVAL', () => {
    it('executor is NOT called on task creation', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(makeUser());
      mockPrisma.automationTask.create.mockResolvedValue(makeTask());
      await service.create('USR-abc', {
        actionType: 'TAKE_SCREENSHOT',
        summary: 'capture',
      });
      expect(mockExecutor.execute).not.toHaveBeenCalled();
    });
  });

  // A04 — Approve happy path
  describe('A04 — approve happy path', () => {
    it('fires APPROVED audit/event then calls executor for immediate task', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(makeTask());
      mockPrisma.automationTask.update.mockResolvedValue(
        makeTask({ status: 'APPROVED', scheduledAt: null }),
      );
      mockPrisma.automationTask.findUniqueOrThrow = jest
        .fn()
        .mockResolvedValue({ id: 'TASK-DB-ID-1' });
      mockPrisma.automationTaskExecution.create.mockResolvedValue({
        ueid: 'AEXEC-GENERATED',
      });
      mockExecutor.execute.mockResolvedValue({ success: true });
      mockPrisma.automationTaskExecution.update.mockResolvedValue({});
      await service.approve('ATASK-001', 'USR-abc');
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTOMATION_TASK_APPROVED' }),
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        'automation.task.approved',
        expect.any(Object),
      );
      expect(mockExecutor.execute).toHaveBeenCalled();
    });
  });

  // A05 — Reject
  describe('A05 — reject', () => {
    it('transitions to REJECTED, stores reason, fires events', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(makeTask());
      mockPrisma.automationTask.update.mockResolvedValue(
        makeTask({ status: 'REJECTED', rejectReason: 'Not safe' }),
      );
      const result = await service.reject('ATASK-001', 'USR-abc', {
        reason: 'Not safe',
      });
      expect(result.status).toBe('REJECTED');
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTOMATION_TASK_REJECTED' }),
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        'automation.task.rejected',
        expect.any(Object),
      );
    });
  });

  // A06/A12 — Invalid transitions
  describe('A06/A12 — invalid state transitions (A12: repeat terminal)', () => {
    it('A06 — approve APPROVED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'APPROVED' }),
      );
      await expect(service.approve('ATASK-001', 'USR-abc')).rejects.toThrow(
        ConflictException,
      );
      expect(mockExecutor.execute).not.toHaveBeenCalled();
    });
    it('A06b — reject APPROVED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'APPROVED' }),
      );
      await expect(
        service.reject('ATASK-001', 'USR-abc', { reason: 'late' }),
      ).rejects.toThrow(ConflictException);
    });
    it('A12a — cancel COMPLETED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'COMPLETED', actorUeid: 'USR-abc' }),
      );
      await expect(service.cancel('ATASK-001', 'USR-abc')).rejects.toThrow(
        ConflictException,
      );
    });
    it('A12b — cancel REJECTED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'REJECTED', actorUeid: 'USR-abc' }),
      );
      await expect(service.cancel('ATASK-001', 'USR-abc')).rejects.toThrow(
        ConflictException,
      );
    });
    it('A12c — cancel FAILED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'FAILED', actorUeid: 'USR-abc' }),
      );
      await expect(service.cancel('ATASK-001', 'USR-abc')).rejects.toThrow(
        ConflictException,
      );
    });
    it('A12d — cancel CANCELLED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'CANCELLED', actorUeid: 'USR-abc' }),
      );
      await expect(service.cancel('ATASK-001', 'USR-abc')).rejects.toThrow(
        ConflictException,
      );
    });
    it('A12e — approve CANCELLED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'CANCELLED' }),
      );
      await expect(service.approve('ATASK-001', 'USR-abc')).rejects.toThrow(
        ConflictException,
      );
    });
    it('A12f — approve FAILED → ConflictException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'FAILED' }),
      );
      await expect(service.approve('ATASK-001', 'USR-abc')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // A08/A09 — Execution result persistence
  describe('A08/A09 — executeTask result persistence', () => {
    beforeEach(() => {
      mockPrisma.automationTask.findUniqueOrThrow = jest
        .fn()
        .mockResolvedValue({ id: 'TASK-DB-ID-1' });
      mockPrisma.automationTaskExecution.create.mockResolvedValue({
        ueid: 'AEXEC-GENERATED',
      });
      mockPrisma.automationTaskExecution.update.mockResolvedValue({});
      mockPrisma.automationTask.update.mockResolvedValue({});
    });

    it('A08 — success → COMPLETED, audit=AUTOMATION_TASK_COMPLETED, event fired', async () => {
      mockExecutor.execute.mockResolvedValue({
        success: true,
        output: { result: 'ok' },
      });
      const status = await service.executeTask({
        ueid: 'ATASK-001',
        actionType: 'OPEN_APPLICATION',
        parameters: {},
        targetDeviceUeid: null,
      });
      expect(status).toBe('COMPLETED');
      expect(mockPrisma.automationTask.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'COMPLETED' }),
        }),
      );
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTOMATION_TASK_COMPLETED' }),
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        'automation.task.completed',
        expect.any(Object),
      );
    });

    it('A09 — failure → FAILED, failureReason stored, audit=AUTOMATION_TASK_FAILED', async () => {
      mockExecutor.execute.mockResolvedValue({
        success: false,
        failureReason: 'App not found',
        errorCode: 'APP_NOT_FOUND',
      });
      const status = await service.executeTask({
        ueid: 'ATASK-001',
        actionType: 'OPEN_APPLICATION',
        parameters: {},
        targetDeviceUeid: null,
      });
      expect(status).toBe('FAILED');
      expect(mockPrisma.automationTask.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'FAILED',
            failureReason: 'App not found',
          }),
        }),
      );
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTOMATION_TASK_FAILED' }),
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        'automation.task.failed',
        expect.any(Object),
      );
    });

    it('keeps a desktop dispatch EXECUTING until its external report arrives', async () => {
      mockExecutor.execute.mockResolvedValue({
        success: true,
        awaitingExternalReport: true,
        output: { dispatched: true },
      });

      const status = await service.executeTask({
        ueid: 'ATASK-001',
        actionType: 'OPEN_APPLICATION',
        parameters: {},
        targetDeviceUeid: null,
      });

      expect(status).toBe('EXECUTING');
      expect(mockPrisma.automationTask.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'EXECUTING' }),
        }),
      );
      expect(mockPrisma.automationTaskExecution.update).not.toHaveBeenCalled();
      expect(mockAudit.record).not.toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTOMATION_TASK_COMPLETED' }),
      );
      expect(mockAudit.record).not.toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTOMATION_TASK_FAILED' }),
      );
      expect(mockEventBus.publish).not.toHaveBeenCalledWith(
        'automation.task.completed',
        expect.any(Object),
      );
      expect(mockEventBus.publish).not.toHaveBeenCalledWith(
        'automation.task.failed',
        expect.any(Object),
      );
    });
  });

  // A10/A11 — Cancellation lifecycle
  describe('A10/A11 — cancel lifecycle', () => {
    it('A10 — PENDING_APPROVAL → CANCELLED', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'PENDING_APPROVAL', actorUeid: 'USR-abc' }),
      );
      mockPrisma.automationTask.update.mockResolvedValue(
        makeTask({ status: 'CANCELLED', actorUeid: 'USR-abc' }),
      );
      const result = await service.cancel('ATASK-001', 'USR-abc');
      expect(result.status).toBe('CANCELLED');
      expect(mockPrisma.automationTask.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'CANCELLED' }),
        }),
      );
    });
    it('A11 — EXECUTING → CANCELLATION_REQUESTED', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'EXECUTING', actorUeid: 'USR-abc' }),
      );
      mockPrisma.automationTask.update.mockResolvedValue(
        makeTask({ status: 'CANCELLATION_REQUESTED', actorUeid: 'USR-abc' }),
      );
      const result = await service.cancel('ATASK-001', 'USR-abc');
      expect(result.status).toBe('CANCELLATION_REQUESTED');
    });
    it('non-owner cancel → ForbiddenException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'PENDING_APPROVAL', actorUeid: 'USR-abc' }),
      );
      await expect(service.cancel('ATASK-001', 'USR-intruder')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // A13 — Inactive user
  describe('A13 — inactive/deleted user blocked on create', () => {
    it('INACTIVE → ForbiddenException, no DB write', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(
        makeUser({ status: 'INACTIVE' }),
      );
      await expect(
        service.create('USR-abc', {
          actionType: 'LOCK_SCREEN',
          summary: 'test',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.automationTask.create).not.toHaveBeenCalled();
    });
    it('soft-deleted user → ForbiddenException', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(
        makeUser({ deletedAt: new Date() }),
      );
      await expect(
        service.create('USR-abc', {
          actionType: 'LOCK_SCREEN',
          summary: 'test',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
    it('unknown user → ForbiddenException', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.create('USR-ghost', {
          actionType: 'LOCK_SCREEN',
          summary: 'test',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // A17 — Scheduling
  describe('A17 — scheduling: execution timing', () => {
    it('future scheduledAt → approve does NOT immediately execute', async () => {
      const future = new Date(Date.now() + 86_400_000);
      mockPrisma.automationTask.findUnique.mockResolvedValue(makeTask());
      mockPrisma.automationTask.update.mockResolvedValue(
        makeTask({ status: 'APPROVED', scheduledAt: future }),
      );
      await service.approve('ATASK-001', 'USR-abc');
      expect(mockExecutor.execute).not.toHaveBeenCalled();
    });
    it('past scheduledAt → approve DOES immediately execute', async () => {
      const past = new Date(Date.now() - 1000);
      mockPrisma.automationTask.findUnique.mockResolvedValue(makeTask());
      mockPrisma.automationTask.update.mockResolvedValue(
        makeTask({ status: 'APPROVED', scheduledAt: past }),
      );
      mockPrisma.automationTask.findUniqueOrThrow = jest
        .fn()
        .mockResolvedValue({ id: 'TASK-DB-ID-1' });
      mockPrisma.automationTaskExecution.create.mockResolvedValue({
        ueid: 'AEXEC-GENERATED',
      });
      mockExecutor.execute.mockResolvedValue({ success: true });
      mockPrisma.automationTaskExecution.update.mockResolvedValue({});
      await service.approve('ATASK-001', 'USR-abc');
      expect(mockExecutor.execute).toHaveBeenCalled();
    });
  });

  // A18 — Task not found
  describe('A18 — task not found', () => {
    beforeEach(() =>
      mockPrisma.automationTask.findUnique.mockResolvedValue(null),
    );
    it('approve → NotFoundException', async () => {
      await expect(service.approve('GHOST', 'USR-x')).rejects.toThrow(
        NotFoundException,
      );
    });
    it('reject → NotFoundException', async () => {
      await expect(
        service.reject('GHOST', 'USR-x', { reason: 'gone' }),
      ).rejects.toThrow(NotFoundException);
    });
    it('cancel → NotFoundException', async () => {
      await expect(service.cancel('GHOST', 'USR-x')).rejects.toThrow(
        NotFoundException,
      );
    });
    it('findByUeid → NotFoundException', async () => {
      await expect(service.findByUeid('GHOST', 'USR-x')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // A19 — Ownership enforcement
  describe('A19 — ownership enforcement', () => {
    it('findByUeid: wrong actorUeid → ForbiddenException', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ actorUeid: 'USR-owner', executions: [] }),
      );
      await expect(
        service.findByUeid('ATASK-001', 'USR-intruder'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('approve: non-owner → ForbiddenException and no state change', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ actorUeid: 'USR-owner' }),
      );
      await expect(
        service.approve('ATASK-001', 'USR-intruder'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.automationTask.update).not.toHaveBeenCalled();
      expect(mockExecutor.execute).not.toHaveBeenCalled();
    });

    it('reject: non-owner → ForbiddenException and no state change', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ actorUeid: 'USR-owner' }),
      );
      await expect(
        service.reject('ATASK-001', 'USR-intruder', { reason: 'not mine' }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.automationTask.update).not.toHaveBeenCalled();
    });
  });

  // A21 — Concurrency guard
  describe('A21 — concurrency: second approve rejected', () => {
    it('if first approve already changed status, second is rejected', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(
        makeTask({ status: 'APPROVED' }),
      );
      await expect(
        service.approve('ATASK-001', 'USR-abc'),
      ).rejects.toThrow(ConflictException);
      expect(mockPrisma.automationTask.update).not.toHaveBeenCalled();
    });
  });

  // State machine constants
  describe('state machine constants', () => {
    it('TERMINAL_STATUSES includes COMPLETED, FAILED, REJECTED, CANCELLED', () => {
      const { TERMINAL_STATUSES } = require('./automation.types');
      expect(TERMINAL_STATUSES.has('COMPLETED')).toBe(true);
      expect(TERMINAL_STATUSES.has('FAILED')).toBe(true);
      expect(TERMINAL_STATUSES.has('REJECTED')).toBe(true);
      expect(TERMINAL_STATUSES.has('CANCELLED')).toBe(true);
      expect(TERMINAL_STATUSES.has('EXECUTING')).toBe(false);
      expect(TERMINAL_STATUSES.has('PENDING_APPROVAL')).toBe(false);
    });
    it('AUTOMATION_ACTION_TYPES exposes only implemented desktop actions', () => {
      const { AUTOMATION_ACTION_TYPES } = require('./automation.types');
      expect(AUTOMATION_ACTION_TYPES).toEqual([
        'OPEN_APPLICATION',
        'CREATE_REMINDER',
        'LOCK_SCREEN',
        'TAKE_SCREENSHOT',
      ]);
    });
  });
});
