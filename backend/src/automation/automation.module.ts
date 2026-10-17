import { Module, OnModuleInit } from '@nestjs/common';
import { AutomationTaskService } from './automation-task.service';
import { AutomationController } from './automation.controller';
import { WorkflowExecutorService, DispatchContext } from './workflow-executor.service';
import { DesktopChannelModule } from './desktop/desktop-channel.module';
import { DesktopChannelService } from './desktop/desktop-channel.service';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { EventsModule } from '../events/events.module';
import { IdentityModule } from '../identity/identity.module';
import { CommonModule } from '../common/common.module';
import { AUTOMATION_ACTION_TYPES } from './automation.types';

/**
 * AutomationModule
 *
 * Wires together the automation task lifecycle:
 *   - AutomationController    — REST API surface
 *   - AutomationTaskService   — State machine, persistence, audit
 *   - WorkflowExecutorService — Handler registry + safe execution
 *   - DesktopChannelModule    — WebSocket gateway + session registry (B5)
 *
 * On init, every AUTOMATION_ACTION_TYPE is registered with a desktop dispatch
 * handler. Server-side handlers can override individual types by calling
 * executor.register() with a custom ActionHandler.
 *
 * To add a new action type:
 *   1. Add it to AUTOMATION_ACTION_TYPES in automation.types.ts
 *   2. The desktop agent declares it in supportedActions on REGISTER
 *   3. No further backend changes are needed
 */
@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    EventsModule,
    IdentityModule,
    CommonModule,
    DesktopChannelModule,
  ],
  controllers: [AutomationController],
  providers: [AutomationTaskService, WorkflowExecutorService],
  exports: [AutomationTaskService, WorkflowExecutorService, DesktopChannelService],
})
export class AutomationModule implements OnModuleInit {
  constructor(
    private readonly executor: WorkflowExecutorService,
    private readonly desktopChannel: DesktopChannelService,
  ) {}

  /**
   * Register the desktop dispatch handler for all action types.
   *
   * Important: approval is enforced BEFORE executeTask() is ever called
   * (AutomationTaskService.approve). This handler only handles WS transport
   * for already-approved tasks.
   */
  onModuleInit(): void {
    const desktopHandler = (ctx: DispatchContext) =>
      this.desktopChannel.dispatchFromExecutor(ctx);

    for (const actionType of AUTOMATION_ACTION_TYPES) {
      this.executor.register(actionType, desktopHandler);
    }
  }
}
