import { Injectable, Logger } from '@nestjs/common';
import { AutomationActionType } from './automation.types';

export interface DispatchContext {
  taskUeid: string;
  executionUeid: string;
  actionType: AutomationActionType;
  parameters: Record<string, unknown>;
  targetDeviceUeid?: string;
}

export interface DispatchResult {
  /**
   * True when the action was accepted by an external executor and its final
   * outcome will arrive in a later report. A transport acknowledgement is not
   * an execution success.
   */
  awaitingExternalReport?: boolean;
  success: boolean;
  output?: Record<string, unknown>;
  failureReason?: string;
  errorCode?: string;
}

export type ActionHandler = (ctx: DispatchContext) => Promise<DispatchResult>;

/**
 * WorkflowExecutorService — the only place where automation tasks are actually run.
 *
 * Design principles:
 * - Only explicitly registered action types can execute. No dynamic dispatch.
 * - Each handler is responsible for its own safety and idempotency.
 * - The executor does NOT modify task state — AutomationTaskService owns the state machine.
 * - A missing handler is always a hard failure, not a silent skip.
 */
@Injectable()
export class WorkflowExecutorService {
  private readonly logger = new Logger(WorkflowExecutorService.name);
  private readonly handlers = new Map<AutomationActionType, ActionHandler>();

  /**
   * Register an action handler. Called during module initialization.
   * Only pre-approved action types (from the AUTOMATION_ACTION_TYPES enum) can be registered.
   */
  register(actionType: AutomationActionType, handler: ActionHandler): void {
    this.handlers.set(actionType, handler);
    this.logger.log(`Action handler registered: ${actionType}`);
  }

  /**
   * Execute a dispatched task. Returns a DispatchResult — never throws.
   * All errors are caught and returned as a failed DispatchResult.
   */
  async execute(ctx: DispatchContext): Promise<DispatchResult> {
    const handler = this.handlers.get(ctx.actionType as AutomationActionType);

    if (!handler) {
      const reason = `No executor is registered for action type '${ctx.actionType}'. ` +
        `The action type must be explicitly implemented before it can run.`;
      this.logger.warn(`[${ctx.taskUeid}] ${reason}`);
      return { success: false, failureReason: reason, errorCode: 'NO_HANDLER' };
    }

    this.logger.log(`[${ctx.taskUeid}] Executing ${ctx.actionType} (execution: ${ctx.executionUeid})`);

    try {
      const result = await handler(ctx);
      if (result.success) {
        this.logger.log(`[${ctx.taskUeid}] ${ctx.actionType} completed successfully.`);
      } else {
        this.logger.warn(`[${ctx.taskUeid}] ${ctx.actionType} failed: ${result.failureReason}`);
      }
      return result;
    } catch (error) {
      const failureReason = error instanceof Error ? error.message : 'Unknown execution error.';
      this.logger.error(`[${ctx.taskUeid}] ${ctx.actionType} threw unexpectedly: ${failureReason}`);
      return {
        success: false,
        failureReason,
        errorCode: 'EXECUTION_EXCEPTION',
      };
    }
  }

  isSupported(actionType: string): boolean {
    return this.handlers.has(actionType as AutomationActionType);
  }

  registeredTypes(): string[] {
    return [...this.handlers.keys()];
  }
}
