import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  JarvisProviderResult,
  JarvisResponseProvider,
} from './contracts/jarvis-turn.types';

type OpenAiResponse = {
  output_text?: unknown;
};

@Injectable()
export class OpenAiJarvisResponseProvider implements JarvisResponseProvider {
  constructor(private readonly configService: ConfigService) {}

  async respond(
    input: Parameters<JarvisResponseProvider['respond']>[0],
  ): Promise<JarvisProviderResult> {
    const provider = this.configService.get<string>('ai.provider')?.toLowerCase();
    const apiKey = this.configService.get<string>('ai.apiKey');
    const model = this.configService.get<string>('ai.model');

    if (provider !== 'openai' || !apiKey || !model) {
      return {
        status: 'NOT_CONFIGURED',
        provider: null,
        reason:
          'JARVIS requires AI_PROVIDER=openai, AI_API_KEY, and AI_MODEL before it can generate a reply.',
      };
    }

    const timeoutMs = this.configService.get<number>('ai.requestTimeoutMs') ?? 30_000;

    try {
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          instructions: this.buildInstructions(input),
          input: input.context.map(({ role, content }) => ({
            role: role === 'assistant' ? 'assistant' : 'user',
            content,
          })),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: 'The configured JARVIS response provider is currently unavailable.',
        };
      }

      const payload = (await response.json()) as OpenAiResponse;
      const content =
        typeof payload.output_text === 'string' ? payload.output_text.trim() : '';

      if (!content) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: 'The configured JARVIS response provider returned no usable reply.',
        };
      }

      return {
        status: 'COMPLETED',
        provider: `openai:${model}`,
        content,
      };
    } catch {
      return {
        status: 'UNAVAILABLE',
        provider: null,
        reason: 'The configured JARVIS response provider could not be reached.',
      };
    }
  }

  private buildInstructions(
    input: Parameters<JarvisResponseProvider['respond']>[0],
  ): string {
    return [
      `${input.persona.name} ${input.persona.version}`,
      ...input.persona.principles,
      'Respond clearly and concisely. State uncertainty when information is unavailable.',
    ].join('\n');
  }
}
