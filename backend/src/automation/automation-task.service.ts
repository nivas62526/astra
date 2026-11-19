import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { UeidService } from '../common/ueid/ueid.service';
import { EventBusService } from '../events/event-bus.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { CreateAutomationTaskDto } from './dto/create-automation-task.dto';
import { RejectAutomationTaskDto } from './dto/reject-automation-task.dto';
import { AUTOMATION_ACTION_TYPES, AutomationTaskStatus, TERMINAL_STATUSES } from './automation.types';
import { WorkflowExecutorService } from './workflow-executor.service';

@Injectable()
export class AutomationTaskService {
  private readonly logger = new Logger(AutomationTaskService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
    private readonly executor: WorkflowExecutorService,
  ) {}

  // ─── Task creation ──────────────────────────────────────────────────────────

  async create(actorUeid: string, dto: CreateAutomationTaskDto) {
    if (!AUTOMATION_ACTION_TYPES.includes(dto.actionType as never)) {
      throw new BadRequestException(`Unsupported action type: '${dto.actionType}'.`);
    }

    const user = await this.requireActiveUser(actorUeid);

    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : undefined;
    if (scheduledAt && isNaN(scheduledAt.getTime())) {
      throw new BadRequestException('scheduledAt must be a valid ISO 8601 date-time string.');
    }
    if (dto.recurring && !dto.cronExpr) {
      throw new BadRequestException('cronExpr is required when recurring is true.');
    }

    const ueid = this.ueidService.generate('ATASK');
    const task = await this.prisma.automationTask.create({
      data: {
        ueid,
        userId: user.id,
        actorUeid,
        actionType: dto.actionType,
        summary: dto.summary,
        parameters: (dto.parameters ?? {}) as Prisma.InputJsonObject,
        status: 'PENDING_APPROVAL',
        scheduledAt,
        recurring: dto.recurring ?? false,
        cronExpr: dto.cronExpr,
        targetDeviceUeid: dto.targetDeviceUeid,
      },
    });

    await this.auditService.record({
      action: 'AUTOMATION_TASK_CREATED',
      entityUeid: task.ueid,
      description: `Automation task created: ${dto.actionType} — ${dto.summary}`,
      metadata: { actionType: dto.actionType, actorUeid },
    });
    await this.eventBus.publish('automation.task.created', {
      taskUeid: task.ueid,
      actionType: task.actionType,
      actorUeid,
    });

    return task;
  }

  // ─── Read ───────────────────────────────────────────────────────────────────

  async findAll(actorUeid: string, status?: AutomationTaskStatus) {
    return this.prisma.automationTask.findMany({
      where: {
        actorUeid,
        ...(status ? { status } : {}),
      },
      include: { executions: { orderBy: { startedAt: 'desc' }, take: 5 } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async findByUeid(ueid: string, actorUeid: string) {
    const task = await this.prisma.automationTask.findUnique({
      where: { ueid },
      include: { executions: { orderBy: { startedAt: 'desc' } } },
    });
    if (!task) throw new NotFoundException(`Automation task '${ueid}' not found.`);
    if (task.actorUeid !== actorUeid) {
      throw new ForbiddenException('You do not have access to this task.');
    }
    return task;
  }

  // ─── Approval lifecycle ─────────────────────────────────────────────────────

  async approve(ueid: string, approverUeid: string) {
    const task = await this.requireTask(ueid);
    if (task.actorUeid !== approverUeid) {
      throw new ForbiddenException('Only the task requester can approve a task.');
    }
    this.requireStatus(task, 'PENDING_APPROVAL', 'approve');

    const approved = await this.prisma.automationTask.update({
      where: { ueid },
      data: {
        status: 'APPROVED',
        approvedBy: approverUeid,
        approvedAt: new Date(),
      },
    });

    await this.auditService.record({
      action: 'AUTOMATION_TASK_APPROVED',
      entityUeid: ueid,
      description: `Task approved by ${approverUeid}.`,
      metadata: { approverUeid },
    });
    await this.eventBus.publish('automation.task.approved', { taskUeid: ueid, approverUeid });

    // Immediately execute if not scheduled for later
    if (!approved.scheduledAt || approved.scheduledAt <= new Date()) {
      await this.executeTask(approved);
    }

    return approved;
  }

  async reject(ueid: string, rejectorUeid: string, dto: RejectAutomationTaskDto) {
    const task = await this.requireTask(ueid);
    if (task.actorUeid !== rejectorUeid) {
      throw new ForbiddenException('Only the task requester can reject a task.');
    }
    this.requireStatus(task, 'PENDING_APPROVAL', 'reject');

    const rejected = await this.prisma.automationTask.update({
      where: { ueid },
      data: {
        status: 'REJECTED',
        rejectedBy: rejectorUeid,
        rejectedAt: new Date(),
        rejectReason: dto.reason,
      },
    });

    await this.auditService.record({
      action: 'AUTOMATION_TASK_REJECTED',
      entityUeid: ueid,
      description: `Task rejected by ${rejectorUeid}. Reason: ${dto.reason ?? 'not provided'}.`,
      metadata: { rejectorUeid, reason: dto.reason },
    });
    await this.eventBus.publish('automation.task.rejected', {
      taskUeid: ueid,
      rejectorUeid,
      reason: dto.reason,
    });

    return rejected;
  }

  // ─── Cancellation ───────────────────────────────────────────────────────────

  async cancel(ueid: string, actorUeid: string) {
    const task = await this.requireTask(ueid);
    if (task.actorUeid !== actorUeid) {
      throw new ForbiddenException('Only the task requester can cancel a task.');
    }
    if (TERMINAL_STATUSES.has(task.status as AutomationTaskStatus)) {
      throw new ConflictException(`Task '${ueid}' is already in a terminal state: ${task.status}.`);
    }

    const targetStatus: AutomationTaskStatus =
      task.status === 'EXECUTING' ? 'CANCELLATION_REQUESTED' : 'CANCELLED';

    const cancelled = await this.prisma.automationTask.update({
      where: { ueid },
      data: { status: targetStatus },
    });

    await this.auditService.record({
      action: 'AUTOMATION_TASK_CANCELLED',
      entityUeid: ueid,
      description: `Task cancellation requested by ${actorUeid}.`,
      metadata: { actorUeid, targetStatus },
    });
    await this.eventBus.publish('automation.task.cancelled', { taskUeid: ueid, actorUeid, targetStatus });

    return cancelled;
  }

  // ─── Execution (internal) ───────────────────────────────────────────────────

  async executeTask(task: { ueid: string; actionType: string; parameters: unknown; targetDeviceUeid: string | null }) {
    const executionUeid = this.ueidService.generate('AEXEC');

    const execution = await this.prisma.automationTaskExecution.create({
      data: {
        ueid: executionUeid,
        taskId: (await this.prisma.automationTask.findUniqueOrThrow({ where: { ueid: task.ueid }, select: { id: true } })).id,
        attempt: 1,
        status: 'STARTED',
        deviceUeid: task.targetDeviceUeid ?? undefined,
      },
    });

    await this.prisma.automationTask.update({
      where: { ueid: task.ueid },
      data: { status: 'EXECUTING', startedAt: new Date() },
    });

    await this.auditService.record({
      action: 'AUTOMATION_TASK_EXECUTING',
      entityUeid: task.ueid,
      description: `Task execution started (execution: ${executionUeid}).`,
      metadata: { executionUeid, actionType: task.actionType },
    });

    const parameters = (task.parameters && typeof task.parameters === 'object' && !Array.isArray(task.parameters))
      ? (task.parameters as Record<string, unknown>)
      : {};

    const result = await this.executor.execute({
      taskUeid: task.ueid,
      executionUeid,
      actionType: task.actionType as never,
      parameters,
      targetDeviceUeid: task.targetDeviceUeid ?? undefined,
    });

    // Desktop dispatch only acknowledges transport acceptance. Its terminal
    // result is persisted by DesktopChannelService when the desktop reports,
    // disconnects, or times out. Do not mistake dispatch for execution.
    if (result.awaitingExternalReport) {
      return 'EXECUTING';
    }

    const finalStatus: AutomationTaskStatus = result.success ? 'COMPLETED' : 'FAILED';
    const now = new Date();

    await this.prisma.automationTaskExecution.update({
      where: { ueid: executionUeid },
      data: {
        status: result.success ? 'COMPLETED' : 'FAILED',
        result: result.output ? (result.output as Prisma.InputJsonObject) : undefined,
        failureReason: result.failureReason,
        errorCode: result.errorCode,
        completedAt: now,
      },
    });

    await this.prisma.automationTask.update({
      where: { ueid: task.ueid },
      data: {
        status: finalStatus,
        result: result.output ? (result.output as Prisma.InputJsonObject) : undefined,
        failureReason: result.failureReason,
        completedAt: now,
      },
    });

    const auditAction = result.success ? 'AUTOMATION_TASK_COMPLETED' : 'AUTOMATION_TASK_FAILED';
    await this.auditService.record({
      action: auditAction,
      entityUeid: task.ueid,
      description: result.success
        ? `Task completed successfully.`
        : `Task failed: ${result.failureReason ?? 'Unknown error.'} (code: ${result.errorCode ?? 'none'})`,
      metadata: { executionUeid, success: result.success, errorCode: result.errorCode },
    });
    await this.eventBus.publish(`automation.task.${result.success ? 'completed' : 'failed'}`, {
      taskUeid: task.ueid,
      executionUeid,
      success: result.success,
    });

    return finalStatus;
  }

  // ─── Guards ─────────────────────────────────────────────────────────────────

  private async requireActiveUser(ueid: string) {
    const user = await this.prisma.user.findUnique({ where: { ueid } });
    if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
      throw new ForbiddenException('The supplied ASTRA identity is invalid or inactive.');
    }
    return user;
  }

  private async requireTask(ueid: string) {
    const task = await this.prisma.automationTask.findUnique({ where: { ueid } });
    if (!task) throw new NotFoundException(`Automation task '${ueid}' not found.`);
    return task;
  }

  private requireStatus(
    task: { ueid: string; status: string },
    required: AutomationTaskStatus,
    operation: string,
  ) {
    if (task.status !== required) {
      throw new ConflictException(
        `Cannot ${operation} task '${task.ueid}': current status is '${task.status}', expected '${required}'.`,
      );
    }
  }
}
