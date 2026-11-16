import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma/prisma.service';
import { UeidService } from '../common/ueid/ueid.service';
import { AuditService } from '../audit/audit.service';
import { EventBusService } from '../events/event-bus.service';

@Injectable()
export class ConversationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
  ) {}

  async create(title?: string, source?: string) {
    const ueid = this.ueidService.generate('CON');

    const conversation = await this.prisma.conversation.create({
      data: {
        ueid,
        entityType: 'CONVERSATION',
        title: title ?? null,
        ...(source ? { source } : {}),
        status: 'ACTIVE',
        version: 1,
      },
    });

    await this.auditService.record({
      action: 'CONVERSATION_CREATED',
      entityUeid: conversation.ueid,
      description: 'Conversation created.',
      ...(source ? { metadata: { source } } : {}),
    });
    await this.eventBus.publish('conversation.created', {
      conversationUeid: conversation.ueid,
      ...(source ? { source } : {}),
    });

    return conversation;
  }

  async findAll() {
    return this.prisma.conversation.findMany({
      where: {
        status: {
          not: 'SOFT_DELETED',
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findByUeid(ueid: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: {
        ueid,
      },
      include: {
        messages: {
          where: {
            status: {
              not: 'SOFT_DELETED',
            },
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
      },
    });

    if (!conversation || conversation.status === 'SOFT_DELETED') {
      throw new NotFoundException(`Conversation ${ueid} not found`);
    }

    return conversation;
  }
}
