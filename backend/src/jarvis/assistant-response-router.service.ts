import { Injectable } from '@nestjs/common';

import type {
  AstraAgent,
  JarvisProviderResult,
  JarvisResponseProvider,
} from './contracts/jarvis-turn.types';
import { GroqJarvisResponseProvider } from './groq-jarvis-response.provider';
import { OllamaJarvisResponseProvider } from './ollama-jarvis-response.provider';

/**
 * Routes an already-authorized turn to its named assistant. This is
 * intentionally a fixed one-to-one mapping: a timeout or outage never causes
 * JARVIS to borrow FRIDAY's local model, or vice versa.
 */
@Injectable()
export class AssistantResponseRouter {
  constructor(
    private readonly groq: GroqJarvisResponseProvider,
    private readonly ollama: OllamaJarvisResponseProvider,
  ) {}

  respond(
    agent: AstraAgent,
    input: Parameters<JarvisResponseProvider['respond']>[0],
  ): Promise<JarvisProviderResult> {
    switch (agent) {
      case 'JARVIS':
        return this.groq.respond(input);
      case 'FRIDAY':
        return this.ollama.respond(input);
    }
  }
}
