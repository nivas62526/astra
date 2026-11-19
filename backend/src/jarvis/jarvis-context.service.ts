import { Injectable } from '@nestjs/common';

import { MessageService } from '../message/message.service';
import { JarvisContextMessage } from './contracts/jarvis-turn.types';

@Injectable()
export class JarvisContextService {
  static readonly maxMessages = 12;

  constructor(private readonly messageService: MessageService) {}

  async build(
    actorUeid: string,
    conversationUeid: string,
  ): Promise<JarvisContextMessage[]> {
    const messages = await this.messageService.findAll(
      actorUeid,
      conversationUeid,
    );

    return messages.slice(-JarvisContextService.maxMessages).map((message) => ({
      ueid: message.ueid,
      role: message.role,
      content: message.content,
      createdAt: message.createdAt,
    }));
  }
}
