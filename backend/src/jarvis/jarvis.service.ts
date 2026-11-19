import { ConflictException, Injectable, Optional } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { UeidService } from '../common/ueid/ueid.service';
import { ConversationService } from '../conversation/conversation.service';
import { EventBusService } from '../events/event-bus.service';
import { KnowledgeService } from '../knowledge/knowledge.service';
import type { KnowledgeSearchResult } from '../knowledge/knowledge.service';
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
    @Optional()
    private readonly knowledgeService?: KnowledgeService,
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

    const knowledge = await this.retrieveKnowledge(actorUeid, input.message);
    const conversationContext = await this.contextService.build(
      actorUeid,
      conversation.ueid,
    );
    const context =
      knowledge.results.length > 0
        ? [
            {
              ueid: 'KNOWLEDGE-CONTEXT',
              role: 'user',
              content: this.buildKnowledgeContext(knowledge.results),
              createdAt: new Date(),
            },
            ...conversationContext,
          ]
        : conversationContext;

    const providerResult = await this.responseRouter.respond(agent, {
      conversationUeid: conversation.ueid,
      client: input.client,
      message: input.message,
      context,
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
        limitations:
          this.knowledgeService && knowledge.status === 'UNAVAILABLE'
            ? [
                'Knowledge retrieval was unavailable; this reply is not grounded in indexed documents.',
              ]
            : [],
        ...(this.knowledgeService
          ? {
              grounding: {
                status: knowledge.status,
                resultCount: knowledge.results.length,
              },
              citations: knowledge.results.map((result) => ({
                documentUeid: result.documentUeid,
                sourceName: result.sourceName,
                documentTitle: result.documentTitle,
                chunkIndex: result.chunkIndex,
                score: result.score,
              })),
            }
          : {}),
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

  private async retrieveKnowledge(
    actorUeid: string,
    message: string,
  ): Promise<{
    status: 'OK' | 'EMPTY_INDEX' | 'UNAVAILABLE';
    results: KnowledgeSearchResult[];
  }> {
    if (!this.knowledgeService) {
      return { status: 'OK', results: [] };
    }

    try {
      const result = await this.knowledgeService.search(actorUeid, message, 5);
      return { status: result.retrievalStatus, results: result.results };
    } catch {
      return { status: 'UNAVAILABLE', results: [] };
    }
  }

  private buildKnowledgeContext(results: KnowledgeSearchResult[]): string {
    const excerpts = results
      .map(
        (result, index) =>
          `[${index + 1}] ${result.documentTitle} (chunk ${result.chunkIndex}, source: ${result.sourceName})\n${result.content}`,
      )
      .join('\n\n');

    return [
      'Owner-scoped knowledge excerpts are provided below.',
      'Answer using these excerpts when relevant and cite them as [document title, chunk N].',
      'If the excerpts do not contain the answer, say that the indexed knowledge does not cover it.',
      '',
      excerpts,
    ].join('\n');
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
