import { Injectable } from '@nestjs/common';

import { AuditService } from '../../audit/audit.service';
import { UeidService } from '../../common/ueid/ueid.service';
import { EventBusService } from '../../events/event-bus.service';
import { PreviewJarvisActionDto } from './dto/preview-jarvis-action.dto';

@Injectable()
export class JarvisActionService {
  constructor(
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
  ) {}

  async preview(input: PreviewJarvisActionDto) {
    const actionUeid = this.ueidService.generate('JACT');
    const result = {
      actionUeid,
      status: 'CONFIRMATION_REQUIRED' as const,
      executionAvailable: false,
      type: input.type,
      summary: input.summary,
      parameters: input.parameters ?? {},
      limitations: [
        'No action executor is enabled in the JARVIS foundation.',
        'A future executor must require explicit user confirmation before performing this action.',
      ],
    };

    await this.auditService.record({
      action: 'JARVIS_ACTION_PREVIEWED',
      entityUeid: actionUeid,
      description: 'JARVIS action preview created without execution.',
      metadata: { type: input.type },
    });
    await this.eventBus.publish('jarvis.action.previewed', result);

    return result;
  }
}
