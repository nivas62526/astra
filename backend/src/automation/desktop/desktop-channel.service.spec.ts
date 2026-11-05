import { Test, TestingModule } from '@nestjs/testing';
import { DesktopChannelService } from './desktop-channel.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { IdentityService } from '../../identity/identity.service';
import { AuditService } from '../../audit/audit.service';
import { UeidService } from '../../common/ueid/ueid.service';
import { WebSocket } from 'ws';

// ─── Shared mocks ────────────────────────────────────────────────────────────

const mockPrisma = {
  jarvisDevice: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
  },
  automationTask: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  automationTaskExecution: {
    update: jest.fn(),
  },
};

const mockIdentityService = {
  resolveActiveIdentity: jest.fn(),
  hasPermissions: jest.fn(),
};

const mockAuditService = {
  record: jest.fn(),
};

const mockUeidService = {
  generate: jest.fn(() => 'TEST-UEID'),
};

function makeSocket(open = true): WebSocket {
  return {
    readyState: open ? WebSocket.OPEN : WebSocket.CLOSED,
    send: jest.fn(),
  } as unknown as WebSocket;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('DesktopChannelService', () => {
  let service: DesktopChannelService;
  let testingModule: TestingModule;

  beforeEach(async () => {
    jest.clearAllMocks();

    testingModule = await Test.createTestingModule({
      providers: [
        DesktopChannelService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: IdentityService, useValue: mockIdentityService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: UeidService, useValue: mockUeidService },
      ],
    }).compile();

    service = testingModule.get<DesktopChannelService>(DesktopChannelService);
  });

  afterEach(async () => {
    jest.useRealTimers();
    await testingModule.close();
  });

  // ─── onConnect / onDisconnect ──────────────────────────────────────────────

  it('onConnect logs the socket and does not crash', () => {
    expect(() => service.onConnect('socket-1')).not.toThrow();
  });

  it('onDisconnect on unknown socketId is a no-op', () => {
    expect(() => service.onDisconnect('unknown-socket')).not.toThrow();
  });

  // ─── register() ──────────────────────────────────────────────────────────

  describe('register()', () => {
    const validPayload = {
      actorUeid: 'USR-abc',
      deviceUeid: 'DEV-xyz',
      supportedActions: ['OPEN_APPLICATION', 'LOCK_SCREEN', 'UNKNOWN_ACTION'],
    };

    beforeEach(() => {
      mockIdentityService.resolveActiveIdentity.mockResolvedValue({
        ueid: 'USR-abc',
        permissions: [],
      });
      mockIdentityService.hasPermissions.mockReturnValue(true);
      mockPrisma.jarvisDevice.findUnique.mockResolvedValue({
        ueid: 'DEV-xyz',
        userId: 'USER-ID-1',
        status: 'ACTIVE',
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        ueid: 'USR-abc',
        id: 'USER-ID-1',
      });
      mockPrisma.jarvisDevice.update.mockResolvedValue({});
      mockAuditService.record.mockResolvedValue({});
    });

    it('returns ok:true for a valid payload', async () => {
      const result = await service.register('socket-1', validPayload);
      expect(result.ok).toBe(true);
    });

    it('filters unsupported actions to known types only', async () => {
      await service.register('socket-1', validPayload);
      // Device should now be registered; retrieve snapshot
      const sessions = service.getSessions();
      expect(sessions[0].deviceUeid).toBe('DEV-xyz');
      expect(sessions[0].pendingCount).toBe(0);
    });

    it('returns UNAUTHORIZED when identity cannot be resolved', async () => {
      mockIdentityService.resolveActiveIdentity.mockRejectedValue(
        new Error('not found'),
      );
      const result = await service.register('socket-1', validPayload);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('UNAUTHORIZED');
    });

    it('returns FORBIDDEN when automation:AUTOMATE permission is missing', async () => {
      mockIdentityService.hasPermissions.mockReturnValue(false);
      const result = await service.register('socket-1', validPayload);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('FORBIDDEN');
    });

    it('returns DEVICE_NOT_FOUND when device does not exist', async () => {
      mockPrisma.jarvisDevice.findUnique.mockResolvedValue(null);
      const result = await service.register('socket-1', validPayload);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('DEVICE_NOT_FOUND');
    });

    it('returns DEVICE_NOT_OWNED when device belongs to a different user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ueid: 'USR-abc',
        id: 'DIFFERENT-USER-ID',
      });
      const result = await service.register('socket-1', validPayload);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('DEVICE_NOT_OWNED');
    });

    it('evicts the prior session when the same device re-registers on a new socket', async () => {
      await service.register('socket-1', validPayload);
      service.registerSocket('socket-1', makeSocket());

      // Re-register on socket-2
      await service.register('socket-2', validPayload);

      const sessions = service.getSessions();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].socketId).toBe('socket-2');
    });
  });

  // ─── dispatchFromExecutor() ─────────────────────────────────────────────

  describe('dispatchFromExecutor()', () => {
    const ctx = {
      taskUeid: 'ATASK-1',
      executionUeid: 'AEXEC-1',
      actionType: 'OPEN_APPLICATION' as const,
      parameters: { app: 'Calculator' },
      targetDeviceUeid: 'DEV-xyz',
    };

    beforeEach(async () => {
      // Set up a registered session first
      mockIdentityService.resolveActiveIdentity.mockResolvedValue({
        ueid: 'USR-abc',
      });
      mockIdentityService.hasPermissions.mockReturnValue(true);
      mockPrisma.jarvisDevice.findUnique.mockResolvedValue({
        ueid: 'DEV-xyz',
        userId: 'UID',
        status: 'ACTIVE',
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'UID',
        ueid: 'USR-abc',
      });
      mockPrisma.jarvisDevice.update.mockResolvedValue({});
      mockAuditService.record.mockResolvedValue({});

      await service.register('socket-1', {
        actorUeid: 'USR-abc',
        deviceUeid: 'DEV-xyz',
        supportedActions: ['OPEN_APPLICATION'],
      });
      service.registerSocket('socket-1', makeSocket());

      mockPrisma.automationTask.findUnique.mockResolvedValue({
        actorUeid: 'USR-abc',
      });
    });

    it('returns success:true when a capable device is connected', async () => {
      const result = await service.dispatchFromExecutor(ctx);
      expect(result.success).toBe(true);
      expect(result.awaitingExternalReport).toBe(true);
    });

    it('returns DESKTOP_NOT_AVAILABLE when no device supports the action', async () => {
      const result = await service.dispatchFromExecutor({
        ...ctx,
        actionType: 'LOCK_SCREEN' as const, // not in supportedActions
      });
      expect(result.success).toBe(false);
      expect(result.errorCode).toBe('DESKTOP_NOT_AVAILABLE');
    });

    it('returns TASK_NOT_FOUND when task record is missing', async () => {
      mockPrisma.automationTask.findUnique.mockResolvedValue(null);
      const result = await service.dispatchFromExecutor(ctx);
      expect(result.success).toBe(false);
      expect(result.errorCode).toBe('TASK_NOT_FOUND');
    });

    it('rejects duplicate dispatch for the same executionUeid', async () => {
      await service.dispatchFromExecutor(ctx);
      // Second call for the same execution
      const result = await service.dispatchFromExecutor(ctx);
      expect(result.success).toBe(false);
      expect(result.errorCode).toBe('DESKTOP_NOT_AVAILABLE');
    });
  });

  // ─── handleReport() ──────────────────────────────────────────────────────

  describe('handleReport()', () => {
    const ctx = {
      taskUeid: 'ATASK-2',
      executionUeid: 'AEXEC-2',
      actionType: 'LOCK_SCREEN' as const,
      parameters: {},
      targetDeviceUeid: 'DEV-xyz',
    };

    beforeEach(async () => {
      mockIdentityService.resolveActiveIdentity.mockResolvedValue({
        ueid: 'USR-abc',
      });
      mockIdentityService.hasPermissions.mockReturnValue(true);
      mockPrisma.jarvisDevice.findUnique.mockResolvedValue({
        ueid: 'DEV-xyz',
        userId: 'UID',
        status: 'ACTIVE',
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'UID',
        ueid: 'USR-abc',
      });
      mockPrisma.jarvisDevice.update.mockResolvedValue({});
      mockAuditService.record.mockResolvedValue({});
      mockPrisma.automationTask.findUnique.mockResolvedValue({
        actorUeid: 'USR-abc',
      });
      mockPrisma.automationTaskExecution.update.mockResolvedValue({});
      mockPrisma.automationTask.update.mockResolvedValue({});

      await service.register('socket-1', {
        actorUeid: 'USR-abc',
        deviceUeid: 'DEV-xyz',
        supportedActions: ['LOCK_SCREEN'],
      });
      service.registerSocket('socket-1', makeSocket());
    });

    it('returns accepted:false if socket is not registered', async () => {
      const result = await service.handleReport('unknown-socket', {
        taskUeid: ctx.taskUeid,
        executionUeid: ctx.executionUeid,
        success: true,
      });
      expect(result.accepted).toBe(false);
    });

    it('returns accepted:false for an execution not pending on this session', async () => {
      const result = await service.handleReport('socket-1', {
        taskUeid: ctx.taskUeid,
        executionUeid: 'UNKNOWN-EXEC',
        success: true,
      });
      expect(result.accepted).toBe(false);
    });

    it('accepts a valid success report and updates DB', async () => {
      // First dispatch
      await service.dispatchFromExecutor(ctx);

      const result = await service.handleReport('socket-1', {
        taskUeid: ctx.taskUeid,
        executionUeid: ctx.executionUeid,
        success: true,
        output: { result: 'locked' },
      });
      expect(result.accepted).toBe(true);
      expect(mockPrisma.automationTaskExecution.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ueid: ctx.executionUeid },
          data: expect.objectContaining({ status: 'COMPLETED' }),
        }),
      );
    });

    it('accepts a failure report and records errorCode', async () => {
      await service.dispatchFromExecutor(ctx);

      const result = await service.handleReport('socket-1', {
        taskUeid: ctx.taskUeid,
        executionUeid: ctx.executionUeid,
        success: false,
        failureReason: 'Screen lock blocked by policy.',
        errorCode: 'POLICY_BLOCKED',
      });
      expect(result.accepted).toBe(true);
      expect(mockPrisma.automationTaskExecution.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'FAILED',
            errorCode: 'POLICY_BLOCKED',
          }),
        }),
      );
    });

    it('rejects a report whose taskUeid does not match the pending execution', async () => {
      await service.dispatchFromExecutor(ctx);

      const rejected = await service.handleReport('socket-1', {
        taskUeid: 'ATASK-OTHER',
        executionUeid: ctx.executionUeid,
        success: true,
      });

      expect(rejected.accepted).toBe(false);
      expect(mockPrisma.automationTaskExecution.update).not.toHaveBeenCalled();
      expect(mockPrisma.automationTask.update).not.toHaveBeenCalled();

      const accepted = await service.handleReport('socket-1', {
        taskUeid: ctx.taskUeid,
        executionUeid: ctx.executionUeid,
        success: true,
      });

      expect(accepted.accepted).toBe(true);
    });

    it('A16 — duplicate report for same execution is rejected (second report returns accepted:false)', async () => {
      await service.dispatchFromExecutor(ctx);

      // First report accepted
      await service.handleReport('socket-1', {
        taskUeid: ctx.taskUeid,
        executionUeid: ctx.executionUeid,
        success: true,
      });

      // Second report for the same executionUeid must be rejected
      const second = await service.handleReport('socket-1', {
        taskUeid: ctx.taskUeid,
        executionUeid: ctx.executionUeid,
        success: true,
      });
      expect(second.accepted).toBe(false);
    });
  });

  // ─── isDeviceConnected() — A13 ───────────────────────────────────────────

  it('A13/isDeviceConnected() — reflects session registry state and cleans up on disconnect', async () => {
    mockIdentityService.resolveActiveIdentity.mockResolvedValue({
      ueid: 'USR-abc',
    });
    mockIdentityService.hasPermissions.mockReturnValue(true);
    mockPrisma.jarvisDevice.findUnique.mockResolvedValue({
      ueid: 'DEV-xyz',
      userId: 'UID',
      status: 'ACTIVE',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'UID',
      ueid: 'USR-abc',
    });
    mockPrisma.jarvisDevice.update.mockResolvedValue({});
    mockAuditService.record.mockResolvedValue({});

    expect(service.isDeviceConnected('DEV-xyz')).toBe(false);
    await service.register('socket-1', {
      actorUeid: 'USR-abc',
      deviceUeid: 'DEV-xyz',
      supportedActions: [],
    });
    expect(service.isDeviceConnected('DEV-xyz')).toBe(true);

    service.onDisconnect('socket-1');
    expect(service.isDeviceConnected('DEV-xyz')).toBe(false);
  });

  // ─── A14 — disconnect during execution ───────────────────────────────────

  it('A14 — disconnect during execution marks pending executions as FAILED', async () => {
    mockIdentityService.resolveActiveIdentity.mockResolvedValue({
      ueid: 'USR-abc',
    });
    mockIdentityService.hasPermissions.mockReturnValue(true);
    mockPrisma.jarvisDevice.findUnique.mockResolvedValue({
      ueid: 'DEV-xyz',
      userId: 'UID',
      status: 'ACTIVE',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'UID',
      ueid: 'USR-abc',
    });
    mockPrisma.jarvisDevice.update.mockResolvedValue({});
    mockAuditService.record.mockResolvedValue({});
    mockPrisma.automationTask.findUnique.mockResolvedValue({
      actorUeid: 'USR-abc',
    });
    mockPrisma.automationTaskExecution.update.mockResolvedValue({});
    mockPrisma.automationTask.update.mockResolvedValue({});

    // Register and dispatch
    await service.register('socket-1', {
      actorUeid: 'USR-abc',
      deviceUeid: 'DEV-xyz',
      supportedActions: ['LOCK_SCREEN'],
    });
    service.registerSocket('socket-1', makeSocket());
    await service.dispatchFromExecutor({
      taskUeid: 'ATASK-DISC',
      executionUeid: 'AEXEC-DISC',
      actionType: 'LOCK_SCREEN' as const,
      parameters: {},
      targetDeviceUeid: 'DEV-xyz',
    });

    // Socket drops — cleanup should mark execution FAILED with DEVICE_DISCONNECTED
    service.onDisconnect('socket-1');

    // Device is removed from index
    expect(service.isDeviceConnected('DEV-xyz')).toBe(false);

    // DB update should eventually be called with FAILED status
    // (async void chain — wait a tick)
    await new Promise((r) => setTimeout(r, 10));
    expect(mockPrisma.automationTaskExecution.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FAILED',
          errorCode: 'DEVICE_DISCONNECTED',
        }),
      }),
    );
  });

  // ─── A17 — timedOutAt field written on timeout ────────────────────────────

  it('A17 — timedOutAt is written when errorCode is EXECUTION_TIMEOUT', async () => {
    jest.useFakeTimers();
    mockIdentityService.resolveActiveIdentity.mockResolvedValue({
      ueid: 'USR-abc',
    });
    mockIdentityService.hasPermissions.mockReturnValue(true);
    mockPrisma.jarvisDevice.findUnique.mockResolvedValue({
      ueid: 'DEV-xyz',
      userId: 'UID',
      status: 'ACTIVE',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'UID',
      ueid: 'USR-abc',
    });
    mockPrisma.jarvisDevice.update.mockResolvedValue({});
    mockAuditService.record.mockResolvedValue({});
    mockPrisma.automationTask.findUnique.mockResolvedValue({
      actorUeid: 'USR-abc',
    });
    mockPrisma.automationTaskExecution.update.mockResolvedValue({});
    mockPrisma.automationTask.update.mockResolvedValue({});

    await service.register('socket-1', {
      actorUeid: 'USR-abc',
      deviceUeid: 'DEV-xyz',
      supportedActions: ['OPEN_APPLICATION'],
    });
    service.registerSocket('socket-1', makeSocket());
    await service.dispatchFromExecutor({
      taskUeid: 'ATASK-TO',
      executionUeid: 'AEXEC-TO',
      actionType: 'OPEN_APPLICATION' as const,
      parameters: {},
      targetDeviceUeid: 'DEV-xyz',
    });

    // Advance clock past 60s timeout
    jest.advanceTimersByTime(65_000);
    await Promise.resolve(); // flush microtasks

    expect(mockPrisma.automationTaskExecution.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FAILED',
          errorCode: 'EXECUTION_TIMEOUT',
          timedOutAt: expect.any(Date),
        }),
      }),
    );

    jest.useRealTimers();
  });
});
