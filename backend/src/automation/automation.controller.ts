import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RequirePermission } from '../identity/decorators/require-permission.decorator';
import { RequestActor } from '../identity/decorators/request-actor.decorator';
import { AutomationTaskService } from './automation-task.service';
import { CreateAutomationTaskDto } from './dto/create-automation-task.dto';
import { RejectAutomationTaskDto } from './dto/reject-automation-task.dto';
import { AutomationTaskStatus } from './automation.types';

/**
 * Automation Task API
 *
 * All endpoints require:
 *  - A valid ASTRA identity header (x-astra-user-ueid)
 *  - The 'automation:AUTOMATE' permission
 *
 * Approval endpoints (approve / reject) additionally require the approver's
 * identity and will be separated into a privileged role in a future iteration.
 */
@Controller('api/v1/automation/tasks')
export class AutomationController {
  constructor(private readonly service: AutomationTaskService) {}

  /**
   * POST /api/v1/automation/tasks
   * Create a new automation task. Always starts in PENDING_APPROVAL.
   */
  @Post()
  @RequirePermission('automation', 'AUTOMATE')
  async create(
    @RequestActor() actorUeid: string,
    @Body() dto: CreateAutomationTaskDto,
  ) {
    const task = await this.service.create(actorUeid, dto);
    return {
      success: true,
      data: {
        taskUeid: task.ueid,
        status: task.status,
        actionType: task.actionType,
        summary: task.summary,
        createdAt: task.createdAt,
      },
    };
  }

  /**
   * GET /api/v1/automation/tasks
   * List tasks for the authenticated actor. Optional ?status= filter.
   */
  @Get()
  @RequirePermission('automation', 'AUTOMATE')
  async findAll(
    @RequestActor() actorUeid: string,
    @Query('status') status?: AutomationTaskStatus,
  ) {
    const tasks = await this.service.findAll(actorUeid, status);
    return { success: true, data: tasks };
  }

  /**
   * GET /api/v1/automation/tasks/:ueid
   * Fetch a single task with its execution history.
   */
  @Get(':ueid')
  @RequirePermission('automation', 'AUTOMATE')
  async findOne(
    @Param('ueid') ueid: string,
    @RequestActor() actorUeid: string,
  ) {
    const task = await this.service.findByUeid(ueid, actorUeid);
    return { success: true, data: task };
  }

  /**
   * PATCH /api/v1/automation/tasks/:ueid/approve
   * Approve a PENDING_APPROVAL task. Triggers immediate execution if not scheduled.
   */
  @Patch(':ueid/approve')
  @RequirePermission('automation', 'AUTOMATE')
  async approve(
    @Param('ueid') ueid: string,
    @RequestActor() approverUeid: string,
  ) {
    const task = await this.service.approve(ueid, approverUeid);
    return { success: true, data: { taskUeid: task.ueid, status: task.status } };
  }

  /**
   * PATCH /api/v1/automation/tasks/:ueid/reject
   * Reject a PENDING_APPROVAL task. Terminates the task lifecycle.
   */
  @Patch(':ueid/reject')
  @RequirePermission('automation', 'AUTOMATE')
  async reject(
    @Param('ueid') ueid: string,
    @RequestActor() rejectorUeid: string,
    @Body() dto: RejectAutomationTaskDto,
  ) {
    const task = await this.service.reject(ueid, rejectorUeid, dto);
    return { success: true, data: { taskUeid: task.ueid, status: task.status } };
  }

  /**
   * DELETE /api/v1/automation/tasks/:ueid/cancel
   * Cancel a non-terminal task. EXECUTING tasks move to CANCELLATION_REQUESTED.
   */
  @Delete(':ueid/cancel')
  @RequirePermission('automation', 'AUTOMATE')
  async cancel(
    @Param('ueid') ueid: string,
    @RequestActor() actorUeid: string,
  ) {
    const task = await this.service.cancel(ueid, actorUeid);
    return { success: true, data: { taskUeid: task.ueid, status: task.status } };
  }
}
