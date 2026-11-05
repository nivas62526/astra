import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { WebSocket } from 'ws';
import { Prisma } from '../../generated/prisma/client';
import { UeidService } from '../../common/ueid/ueid.service';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { IdentityService } from '../../identity/identity.service';
import { AUTOMATION_ACTION_TYPES } from '../automation.types';
import { DispatchContext, DispatchResult } from '../workflow-executor.service';
import {
  DesktopDispatchOptions,
  DesktopDispatchResult,
  DesktopSession,
  DispatchPayload,
  ExecutionReportPayload,
  RegisterPayload,
  WS_MESSAGE_TYPE,
  WsEnvelope,
} from './desktop-channel.types';

/** Default execution timeout: 60 seconds. */
const DEFAULT_TIMEOUT_MS = 60_000;

/**
 * Internal session record (extends the public DesktopSession interface with
 * the reverse execution→task lookup map kept private to this service).
 */
interface InternalSession extends DesktopSession {
  /** Maps executionUeid → taskUeid so disconnect cleanup can look up the task. */
  executionTaskMap: Map<string, string>;
}

/**
 * DesktopChannelService
 *
 * Owns the in-memory registry of connected desktop sessions.
 * All session mutation (connect / register / disconnect / report) flows here.
 *
 * Design rules enforced:
 *  - Approvals stay on the backend (AutomationTaskService). This service only
 *    dispatches tasks that are ALREADY approved.
 *  - Only action types in AUTOMATION_ACTION_TYPES can ever be dispatched.
 *  - Duplicate dispatch to an execution already pending is rejected (no silent double-fire).
 *  - Disconnected sockets are cleaned up immediately; no leaked timeout handles.
 *  - A deviceUeid can only have one active session; a second REGISTER evicts the first.
 */
@Injectable()
export class DesktopChannelService implements OnModuleDestroy {
  private readonly logger = new Logger(DesktopChannelService.name);

  /** socketId → InternalSession */
  private readonly sessions = new Map<string, InternalSession>();

  /** deviceUeid → socketId — for targeted dispatch */
  private readonly deviceIndex = new Map<string, string>();

  /** executionUeid → timeout handle */
  private readonly timeoutHandles = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();

  /** executionUeid → WebSocket — for timeout callbacks */
  private readonly executionSockets = new Map<string, WebSocket>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly identityService: IdentityService,
    private readonly auditService: AuditService,
    // UeidService kept for future use (e.g. generating sub-execution IDs)
    private readonly ueidService: UeidService,
  ) {}

  /**
   * Clear in-memory execution state during a graceful Nest shutdown. The
   * database retains the authoritative task state; the process must not leave
   * timers or socket references alive while it exits.
   */
  onModuleDestroy(): void {
    for (const handle of this.timeoutHandles.values()) {
      clearTimeout(handle);
    }

    this.timeoutHandles.clear();
    this.executionSockets.clear();
    this.socketMap.clear();
    this.deviceIndex.clear();
    this.sessions.clear();
  }

  // ─── Connection lifecycle ────────────────────────────────────────────────

  /** Called by the gateway when a raw socket connects (before registration). */
  onConnect(socketId: string): void {
    this.logger.debug(`Desktop socket connected: ${socketId}`);
  }

  /**
   * Called by the gateway when a socket closes (clean or error).
   * Cleans up the session, device index, and all pending timeout handles.
   */
  onDisconnect(socketId: string): void {
    const session = this.sessions.get(socketId);
    if (!session) {
      this.logger.debug(`Unregistered socket disconnected: ${socketId}`);
      return;
    }

    // Fail every execution that was still pending when the socket dropped
    for (const [
      executionUeid,
      deadline,
    ] of session.pendingExecutions.entries()) {
      void deadline; // deadline is recorded for audit; unused in cleanup path
      const taskUeid =
        session.executionTaskMap.get(executionUeid) ?? executionUeid;

      this.clearExecutionTimeout(executionUeid);
      this.executionSockets.delete(executionUeid);

      this.logger.warn(
        `[${session.deviceUeid}] Execution ${executionUeid} lost on disconnect — marking FAILED.`,
      );
      void this.markExecutionFailed(
        executionUeid,
        taskUeid,
        'DEVICE_DISCONNECTED',
        'Desktop device disconnected before reporting execution result.',
      );
    }

    this.deviceIndex.delete(session.deviceUeid);
    this.sessions.delete(socketId);
    this.logger.log(
      `Desktop session removed: device=${session.deviceUeid} actor=${session.actorUeid}`,
    );
  }

  // ─── Registration ────────────────────────────────────────────────────────

  /**
   * Authenticates and registers a desktop agent.
   *
   * Steps:
   *  1. Resolve identity → verify ACTIVE user with automation:AUTOMATE permission.
   *  2. Verify deviceUeid exists, is ACTIVE, and belongs to this user.
   *  3. Evict any existing session for the same device (new connection wins).
   *  4. Filter supportedActions to known AUTOMATION_ACTION_TYPES only.
   *  5. Persist session in memory + update device.lastSeenAt in DB.
   */
  async register(
    socketId: string,
    payload: RegisterPayload,
  ): Promise<{ ok: true } | { ok: false; reason: string; code: string }> {
    const { actorUeid, deviceUeid, supportedActions } = payload;

    // Step 1 — identity + permission check
    let identity: Awaited<
      ReturnType<typeof this.identityService.resolveActiveIdentity>
    >;
    try {
      identity = await this.identityService.resolveActiveIdentity(actorUeid);
    } catch {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        reason: 'Unknown or inactive ASTRA identity.',
      };
    }

    if (
      !this.identityService.hasPermissions(identity, [
        { resource: 'automation', action: 'AUTOMATE' },
      ])
    ) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        reason: 'Missing automation:AUTOMATE permission.',
      };
    }

    // Step 2 — device ownership check
    const device = await this.prisma.jarvisDevice.findUnique({
      where: { ueid: deviceUeid },
    });
    if (!device || device.status !== 'ACTIVE') {
      return {
        ok: false,
        code: 'DEVICE_NOT_FOUND',
        reason: `Device '${deviceUeid}' not found or inactive.`,
      };
    }
    const user = await this.prisma.user.findUnique({
      where: { ueid: actorUeid },
    });
    if (!user || device.userId !== user.id) {
      return {
        ok: false,
        code: 'DEVICE_NOT_OWNED',
        reason: 'Device does not belong to this identity.',
      };
    }

    // Step 3 — evict any prior session for this device
    const priorSocketId = this.deviceIndex.get(deviceUeid);
    if (priorSocketId && priorSocketId !== socketId) {
      this.logger.warn(
        `Evicting prior session for device=${deviceUeid} socket=${priorSocketId}`,
      );
      this.onDisconnect(priorSocketId);
    }

    // Step 4 — filter to known action types
    const knownSet = new Set<string>(AUTOMATION_ACTION_TYPES);
    const filtered = new Set(supportedActions.filter((a) => knownSet.has(a)));

    // Step 5 — store session
    const session: InternalSession = {
      socketId,
      actorUeid,
      deviceUeid,
      supportedActions: filtered,
      lastSeenAt: new Date(),
      pendingExecutions: new Map(),
      executionTaskMap: new Map(),
    };
    this.sessions.set(socketId, session);
    this.deviceIndex.set(deviceUeid, socketId);

    // Touch device lastSeenAt
    await this.prisma.jarvisDevice.update({
      where: { ueid: deviceUeid },
      data: { lastSeenAt: new Date() },
    });

    await this.auditService.record({
      action: 'DESKTOP_AGENT_REGISTERED',
      entityUeid: deviceUeid,
      description: `Desktop agent registered: device=${deviceUeid} actor=${actorUeid} actions=[${[...filtered].join(',')}]`,
      metadata: { socketId, actorUeid, supportedActions: [...filtered] },
    });

    this.logger.log(
      `Desktop agent registered: device=${deviceUeid} actor=${actorUeid} actions=[${[...filtered].join(',')}]`,
    );
    return { ok: true };
  }

  // ─── Dispatch ────────────────────────────────────────────────────────────

  /**
   * Internal dispatch: finds a connected session and sends the DISPATCH envelope.
   * Called by dispatchFromExecutor() which is the public entry point.
   */
  private async dispatchInternal(
    opts: DesktopDispatchOptions,
  ): Promise<DesktopDispatchResult> {
    const {
      taskUeid,
      executionUeid,
      actionType,
      parameters,
      targetDeviceUeid,
      actorUeid,
    } = opts;
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    // Guard: action type must be registered
    if (!(AUTOMATION_ACTION_TYPES as readonly string[]).includes(actionType)) {
      return {
        dispatched: false,
        failureReason: `Unknown action type: '${actionType}'.`,
      };
    }

    // Find the target session
    const targetSession = this.resolveTargetSession(
      actorUeid,
      actionType,
      targetDeviceUeid,
    );
    if (!targetSession) {
      const reason = targetDeviceUeid
        ? `Target device '${targetDeviceUeid}' is not connected or does not support '${actionType}'.`
        : `No connected device for actor '${actorUeid}' supports '${actionType}'.`;
      return { dispatched: false, failureReason: reason };
    }

    // Guard: no duplicate dispatch for the same execution
    if (targetSession.pendingExecutions.has(executionUeid)) {
      return {
        dispatched: false,
        failureReason: `Execution '${executionUeid}' is already pending on device '${targetSession.deviceUeid}'.`,
      };
    }

    // Record the pending execution
    const deadline = new Date(Date.now() + timeoutMs);
    targetSession.pendingExecutions.set(executionUeid, deadline);
    targetSession.executionTaskMap.set(executionUeid, taskUeid);

    // Find the desktop's own socket to send the DISPATCH on
    // (The gateway passes its client sockets; we look them up by socketId)
    const desktopSocket = this.getSocketForSession(targetSession.socketId);
    if (!desktopSocket || desktopSocket.readyState !== WebSocket.OPEN) {
      targetSession.pendingExecutions.delete(executionUeid);
      targetSession.executionTaskMap.delete(executionUeid);
      return {
        dispatched: false,
        failureReason: 'Target socket closed before dispatch could be sent.',
      };
    }

    this.executionSockets.set(executionUeid, desktopSocket);

    // Send DISPATCH to the desktop
    const dispatchEnvelope: WsEnvelope<DispatchPayload> = {
      type: WS_MESSAGE_TYPE.DISPATCH,
      payload: {
        taskUeid,
        executionUeid,
        actionType,
        parameters,
        deadline: deadline.toISOString(),
      },
    };
    desktopSocket.send(JSON.stringify(dispatchEnvelope));

    // Arm timeout
    const handle = setTimeout(() => {
      this.handleExecutionTimeout(
        executionUeid,
        taskUeid,
        targetSession.socketId,
      );
    }, timeoutMs);
    this.timeoutHandles.set(executionUeid, handle);

    await this.auditService.record({
      action: 'DESKTOP_TASK_DISPATCHED',
      entityUeid: taskUeid,
      description: `Task dispatched to device=${targetSession.deviceUeid} execution=${executionUeid}.`,
      metadata: {
        executionUeid,
        deviceUeid: targetSession.deviceUeid,
        actionType,
        deadline: deadline.toISOString(),
      },
    });

    this.logger.log(
      `[${taskUeid}] Dispatched ${actionType} → device=${targetSession.deviceUeid} exec=${executionUeid} deadline=${deadline.toISOString()}`,
    );

    return { dispatched: true, socketId: targetSession.socketId };
  }

  // ─── Execution report ────────────────────────────────────────────────────

  /**
   * Process an EXECUTION_REPORT from a desktop agent.
   * Cancels the pending timeout and persists the result to the DB.
   */
  async handleReport(
    socketId: string,
    payload: ExecutionReportPayload,
  ): Promise<{ accepted: true } | { accepted: false; reason: string }> {
    const {
      executionUeid,
      taskUeid,
      success,
      output,
      failureReason,
      errorCode,
    } = payload;

    const session = this.sessions.get(socketId);
    if (!session) {
      return { accepted: false, reason: 'Socket is not registered.' };
    }

    if (!session.pendingExecutions.has(executionUeid)) {
      return {
        accepted: false,
        reason: `Execution '${executionUeid}' is not pending on this session (already reported or timed out).`,
      };
    }

    // Bind the client report to the task selected by the server at dispatch
    // time. A connected device must not be able to apply a valid execution ID
    // to another task by substituting taskUeid in its report.
    const expectedTaskUeid = session.executionTaskMap.get(executionUeid);
    if (expectedTaskUeid !== taskUeid) {
      return {
        accepted: false,
        reason: `Execution '${executionUeid}' belongs to task '${expectedTaskUeid ?? 'unknown'}', not '${taskUeid}'.`,
      };
    }

    // Cancel timeout and clean up tracking
    this.clearExecutionTimeout(executionUeid);
    this.executionSockets.delete(executionUeid);
    session.pendingExecutions.delete(executionUeid);
    session.executionTaskMap.delete(executionUeid);
    session.lastSeenAt = new Date();

    // Persist result
    await this.persistExecutionResult({
      executionUeid,
      taskUeid: expectedTaskUeid,
      success,
      output,
      failureReason,
      errorCode,
    });

    await this.auditService.record({
      action: success ? 'DESKTOP_TASK_COMPLETED' : 'DESKTOP_TASK_FAILED',
      entityUeid: expectedTaskUeid,
      description: success
        ? `Desktop execution '${executionUeid}' completed successfully.`
        : `Desktop execution '${executionUeid}' failed: ${failureReason ?? 'unknown'} (${errorCode ?? 'none'}).`,
      metadata: { executionUeid, success, errorCode },
    });

    this.logger.log(
      `[${expectedTaskUeid}] Report accepted: exec=${executionUeid} success=${success}${success ? '' : ` reason=${failureReason}`}`,
    );

    return { accepted: true };
  }

  // ─── Executor bridge ─────────────────────────────────────────────────────

  /**
   * Called by AutomationModule's WorkflowExecutor handler.
   * Translates a DispatchContext into a DesktopDispatchOptions call and
   * returns a DispatchResult compatible with the WorkflowExecutorService API.
   *
   * Actual success/failure comes LATER via the desktop's EXECUTION_REPORT —
   * at that point handleReport() updates the DB directly.
   * This method returns an external-report pending result once the task is
   * dispatched to a live socket. The execution record tracks the real outcome.
   */
  async dispatchFromExecutor(ctx: DispatchContext): Promise<DispatchResult> {
    // Resolve actorUeid from the task record (not in DispatchContext)
    const task = await this.prisma.automationTask.findUnique({
      where: { ueid: ctx.taskUeid },
      select: { actorUeid: true },
    });
    if (!task) {
      return {
        success: false,
        failureReason: `Task '${ctx.taskUeid}' not found.`,
        errorCode: 'TASK_NOT_FOUND',
      };
    }

    const opts: DesktopDispatchOptions = {
      taskUeid: ctx.taskUeid,
      executionUeid: ctx.executionUeid,
      actionType: ctx.actionType,
      parameters: ctx.parameters,
      targetDeviceUeid: ctx.targetDeviceUeid,
      actorUeid: task.actorUeid,
    };

    const result = await this.dispatchInternal(opts);

    if (!result.dispatched) {
      return {
        success: false,
        failureReason: result.failureReason,
        errorCode: 'DESKTOP_NOT_AVAILABLE',
      };
    }

    return {
      success: true,
      awaitingExternalReport: true,
      output: { dispatched: true, socketId: result.socketId },
    };
  }

  // ─── Introspection ───────────────────────────────────────────────────────

  /** Safe snapshot of currently connected sessions (no socket refs leaked). */
  getSessions(): Array<{
    socketId: string;
    deviceUeid: string;
    actorUeid: string;
    pendingCount: number;
    lastSeenAt: Date;
  }> {
    return [...this.sessions.values()].map((s) => ({
      socketId: s.socketId,
      deviceUeid: s.deviceUeid,
      actorUeid: s.actorUeid,
      pendingCount: s.pendingExecutions.size,
      lastSeenAt: s.lastSeenAt,
    }));
  }

  isDeviceConnected(deviceUeid: string): boolean {
    return this.deviceIndex.has(deviceUeid);
  }

  // ─── Private helpers ─────────────────────────────────────────────────────

  /**
   * Gateway registers its client sockets here so dispatch can send on them.
   * Key: socketId assigned in handleConnection.
   */
  private readonly socketMap = new Map<string, WebSocket>();

  /** Called by the gateway immediately after assigning socket.id. */
  registerSocket(socketId: string, socket: WebSocket): void {
    this.socketMap.set(socketId, socket);
  }

  /** Called by the gateway in handleDisconnect before onDisconnect. */
  deregisterSocket(socketId: string): void {
    this.socketMap.delete(socketId);
  }

  private getSocketForSession(socketId: string): WebSocket | undefined {
    return this.socketMap.get(socketId);
  }

  private resolveTargetSession(
    actorUeid: string,
    actionType: string,
    targetDeviceUeid?: string,
  ): InternalSession | undefined {
    if (targetDeviceUeid) {
      const socketId = this.deviceIndex.get(targetDeviceUeid);
      if (!socketId) return undefined;
      const session = this.sessions.get(socketId);
      if (!session || session.actorUeid !== actorUeid) return undefined;
      if (!session.supportedActions.has(actionType)) return undefined;
      return session;
    }

    // Fallback: any capable session for this actor
    for (const session of this.sessions.values()) {
      if (
        session.actorUeid === actorUeid &&
        session.supportedActions.has(actionType)
      ) {
        return session;
      }
    }
    return undefined;
  }

  private handleExecutionTimeout(
    executionUeid: string,
    taskUeid: string,
    socketId: string,
  ): void {
    this.logger.warn(`[${taskUeid}] Execution ${executionUeid} timed out.`);

    const session = this.sessions.get(socketId);
    if (session) {
      session.pendingExecutions.delete(executionUeid);
      session.executionTaskMap.delete(executionUeid);
    }
    this.executionSockets.delete(executionUeid);
    this.timeoutHandles.delete(executionUeid);

    void this.markExecutionFailed(
      executionUeid,
      taskUeid,
      'EXECUTION_TIMEOUT',
      'Desktop agent did not report within the allowed time.',
    );
  }

  private clearExecutionTimeout(executionUeid: string): void {
    const handle = this.timeoutHandles.get(executionUeid);
    if (handle !== undefined) {
      clearTimeout(handle);
      this.timeoutHandles.delete(executionUeid);
    }
  }

  private async persistExecutionResult(report: {
    executionUeid: string;
    taskUeid: string;
    success: boolean;
    output?: Record<string, unknown>;
    failureReason?: string;
    errorCode?: string;
    /** Set to true when the failure is due to a timeout or device disconnect. */
    isTimeout?: boolean;
  }): Promise<void> {
    const now = new Date();
    const finalStatus = report.success ? 'COMPLETED' : 'FAILED';

    // Write timedOutAt when the failure is timeout/disconnect-induced
    const timedOutAt = !report.success && report.isTimeout ? now : undefined;

    await this.prisma.automationTaskExecution.update({
      where: { ueid: report.executionUeid },
      data: {
        status: finalStatus,
        result: (report.output as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        failureReason: report.failureReason,
        errorCode: report.errorCode,
        completedAt: now,
        ...(timedOutAt ? { timedOutAt } : {}),
      },
    });

    await this.prisma.automationTask.update({
      where: { ueid: report.taskUeid },
      data: {
        status: finalStatus,
        result: (report.output as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        failureReason: report.failureReason,
        completedAt: now,
      },
    });
  }

  private async markExecutionFailed(
    executionUeid: string,
    taskUeid: string,
    errorCode: string,
    failureReason: string,
  ): Promise<void> {
    // Mark as timeout if the error code indicates a timeout or disconnect
    const isTimeout =
      errorCode === 'EXECUTION_TIMEOUT' || errorCode === 'DEVICE_DISCONNECTED';
    try {
      await this.persistExecutionResult({
        executionUeid,
        taskUeid,
        success: false,
        failureReason,
        errorCode,
        isTimeout,
      });
      await this.auditService.record({
        action: 'DESKTOP_TASK_FAILED',
        entityUeid: taskUeid,
        description: `Execution ${executionUeid} marked failed: ${failureReason}`,
        metadata: { executionUeid, errorCode, isTimeout },
      });
    } catch (err) {
      this.logger.error(
        `Failed to mark execution ${executionUeid} as FAILED in DB: ${(err as Error).message}`,
      );
    }
  }
}
