import { Inject, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { UeidService } from '../common/ueid/ueid.service';
import { ConversationService } from '../conversation/conversation.service';
import { EventBusService } from '../events/event-bus.service';
import { MessageService } from '../message/message.service';
import {
  JARVIS_RESPONSE_PROVIDER,
  JARVIS_TURN_CONTRACT_VERSION,
  JarvisTurnInput,
} from './contracts/jarvis-turn.types';
import type { JarvisResponseProvider } from './contracts/jarvis-turn.types';
import { JarvisContextService } from './jarvis-context.service';
import { JarvisPersonaService } from './jarvis-persona.service';

@Injectable()
export class JarvisService {
  constructor(
    private readonly conversationService: ConversationService,
    private readonly messageService: MessageService,
    private readonly contextService: JarvisContextService,
    private readonly personaService: JarvisPersonaService,
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
    @Inject(JARVIS_RESPONSE_PROVIDER)
    private readonly responseProvider: JarvisResponseProvider,
  ) {}

  async submitTurn(input: JarvisTurnInput) {
    const conversation = input.conversationUeid
      ? await this.conversationService.findByUeid(input.conversationUeid)
      : await this.conversationService.create(input.conversationTitle);

    const userMessage = await this.messageService.create(
      conversation.ueid,
      'user',
      input.message,
    );
    const turnUeid = this.ueidService.generate('JTURN');

    await this.auditService.record({
      action: 'JARVIS_TURN_ACCEPTED',
      entityUeid: turnUeid,
      description: 'JARVIS conversation turn accepted.',
      metadata: {
        client: input.client,
        conversationUeid: conversation.ueid,
        userMessageUeid: userMessage.ueid,
      },
    });

    await this.eventBus.publish('jarvis.turn.accepted', {
      turnUeid,
      client: input.client,
      conversationUeid: conversation.ueid,
      userMessageUeid: userMessage.ueid,
    });

    const providerResult = await this.responseProvider.respond({
      conversationUeid: conversation.ueid,
      client: input.client,
      message: input.message,
      context: await this.contextService.build(conversation.ueid),
      persona: this.personaService.getPersona(),
    });

    if (providerResult.status === 'COMPLETED') {
      const assistantMessage = await this.messageService.create(
        conversation.ueid,
        'assistant',
        providerResult.content,
      );

      await this.eventBus.publish('jarvis.turn.completed', {
        turnUeid,
        conversationUeid: conversation.ueid,
        assistantMessageUeid: assistantMessage.ueid,
        provider: providerResult.provider,
      });

      return {
        version: JARVIS_TURN_CONTRACT_VERSION,
        status: 'COMPLETED',
        turnUeid,
        conversationUeid: conversation.ueid,
        userMessage,
        assistant: {
          status: 'COMPLETED',
          provider: providerResult.provider,
          message: assistantMessage,
        },
        limitations: [],
      };
    }

    return {
      version: JARVIS_TURN_CONTRACT_VERSION,
      status: 'ACCEPTED',
      turnUeid,
      conversationUeid: conversation.ueid,
      userMessage,
      assistant: {
        status: providerResult.status,
        provider: null,
        message: null,
      },
      limitations: [providerResult.reason],
    };
  }
}
