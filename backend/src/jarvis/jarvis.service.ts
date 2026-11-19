import { ConflictException, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { UeidService } from '../common/ueid/ueid.service';
import { ConversationService } from '../conversation/conversation.service';
import { EventBusService } from '../events/event-bus.service';
import { MessageService } from '../message/message.service';
import {
  DEFAULT_ASTRA_AGENT,
  JARVIS_TURN_CONTRACT_VERSION,
  JarvisTurnInput,
} from './contracts/jarvis-turn.types';
import { AssistantResponseRouter } from './assistant-response-router.service';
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
    private readonly responseRouter: AssistantResponseRouter,
  ) {}

  async submitTurn(actorUeid: string, input: JarvisTurnInput) {
    const agent = input.agent ?? DEFAULT_ASTRA_AGENT;
    const conversationSource = `ASTRA_AGENT:${agent}`;
    const conversation = input.conversationUeid
      ? await this.conversationService.findByUeid(
          actorUeid,
          input.conversationUeid,
        )
      : await this.conversationService.create(
          actorUeid,
          input.conversationTitle,
          conversationSource,
        );

    this.assertConversationAgent(conversation.source, agent);

    const userMessage = await this.messageService.create(
      actorUeid,
      conversation.ueid,
      'user',
      input.message,
      conversationSource,
    );
    const turnUeid = this.ueidService.generate('JTURN');

    await this.auditService.record({
      action: 'JARVIS_TURN_ACCEPTED',
      entityUeid: turnUeid,
      description: 'JARVIS conversation turn accepted.',
      metadata: {
        client: input.client,
        agent,
        conversationUeid: conversation.ueid,
        userMessageUeid: userMessage.ueid,
      },
    });

    await this.eventBus.publish('jarvis.turn.accepted', {
      turnUeid,
      client: input.client,
      agent,
      conversationUeid: conversation.ueid,
      userMessageUeid: userMessage.ueid,
    });

    const providerResult = await this.responseRouter.respond(agent, {
      conversationUeid: conversation.ueid,
      client: input.client,
      message: input.message,
      context: await this.contextService.build(actorUeid, conversation.ueid),
      persona: this.personaService.getPersona(agent),
    });

    if (providerResult.status === 'COMPLETED') {
      const assistantMessage = await this.messageService.create(
        actorUeid,
        conversation.ueid,
        'assistant',
        providerResult.content,
        conversationSource,
      );

      await this.eventBus.publish('jarvis.turn.completed', {
        turnUeid,
        conversationUeid: conversation.ueid,
        agent,
        assistantMessageUeid: assistantMessage.ueid,
        provider: providerResult.provider,
      });

      return {
        version: JARVIS_TURN_CONTRACT_VERSION,
        agent,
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
      agent,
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

  private assertConversationAgent(
    source: string | null | undefined,
    agent: typeof DEFAULT_ASTRA_AGENT | 'FRIDAY',
  ): void {
    if (!source) {
      if (agent === 'FRIDAY') {
        throw new ConflictException(
          'This legacy conversation belongs to JARVIS. Start a new conversation to speak with FRIDAY.',
        );
      }
      return;
    }

    const expectedSource = `ASTRA_AGENT:${agent}`;
    if (source !== expectedSource) {
      throw new ConflictException(
        'A conversation cannot be shared between JARVIS and FRIDAY.',
      );
    }
  }
}
