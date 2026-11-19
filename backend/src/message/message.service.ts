import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma/prisma.service';
import { UeidService } from '../common/ueid/ueid.service';
import { AuditService } from '../audit/audit.service';
import { EventBusService } from '../events/event-bus.service';

@Injectable()
export class MessageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
  ) {}

  async create(
    actorUeid: string,
    conversationUeid: string,
    role: string,
    content: string,
    source?: string,
  ) {
    const conversation = await this.requireOwnedConversation(
      actorUeid,
      conversationUeid,
    );

    const ueid = this.ueidService.generate('MSG');

    const message = await this.prisma.message.create({
      data: {
        ueid,
        entityType: 'MESSAGE',
        conversationId: conversation.id,
        role,
        content,
        ...(source ? { source } : {}),
        status: 'ACTIVE',
        version: 1,
      },
    });

    await this.auditService.record({
      action: 'MESSAGE_CREATED',
      entityUeid: message.ueid,
      description: 'Message created.',
      metadata: { conversationUeid, ...(source ? { source } : {}) },
    });
    await this.eventBus.publish('message.created', {
      messageUeid: message.ueid,
      conversationUeid,
      ...(source ? { source } : {}),
    });

    return message;
  }

  async findAll(actorUeid: string, conversationUeid: string) {
    const conversation = await this.requireOwnedConversation(
      actorUeid,
      conversationUeid,
    );

    return this.prisma.message.findMany({
      where: {
        conversationId: conversation.id,
        status: {
          not: 'SOFT_DELETED',
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  private async requireOwnedConversation(
    actorUeid: string,
    conversationUeid: string,
  ) {
    const conversation = await this.prisma.conversation.findUnique({
      where: {
        ueid: conversationUeid,
      },
    });

    if (
      !conversation ||
      conversation.status === 'SOFT_DELETED' ||
      conversation.ownerUeid !== actorUeid
    ) {
      throw new NotFoundException(`Conversation ${conversationUeid} not found`);
    }

    return conversation;
  }
}
