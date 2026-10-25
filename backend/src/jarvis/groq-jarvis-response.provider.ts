import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  JarvisProviderResult,
  JarvisResponseProvider,
} from './contracts/jarvis-turn.types';

/**
 * Groq-backed JARVIS response provider.
 *
 * Uses Groq's OpenAI-compatible chat completions endpoint
 * (https://api.groq.com/openai/v1/chat/completions) to generate
 * conversational responses.
 *
 * Configuration (backend/.env):
 *   AI_PROVIDER=groq
 *   AI_API_KEY=gsk_your_groq_api_key
 *   AI_MODEL=llama-3.3-70b-versatile
 *   AI_BASE_URL=https://api.groq.com/openai/v1   (optional override)
 *   AI_REQUEST_TIMEOUT_MS=30000                    (optional)
 */

interface GroqChatChoice {
  index: number;
  message?: { role?: string; content?: string };
  finish_reason?: string;
}

interface GroqChatResponse {
  id?: string;
  choices?: GroqChatChoice[];
  error?: { message?: string; type?: string; code?: string };
}

@Injectable()
export class GroqJarvisResponseProvider implements JarvisResponseProvider {
  static readonly DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';

  constructor(private readonly configService: ConfigService) {}

  async respond(
    input: Parameters<JarvisResponseProvider['respond']>[0],
  ): Promise<JarvisProviderResult> {
    const provider = this.configService.get<string>('ai.provider')?.toLowerCase();
    const apiKey = this.configService.get<string>('ai.apiKey');
    const model = this.configService.get<string>('ai.model');

    if (provider !== 'groq' || !apiKey || !model) {
      return {
        status: 'NOT_CONFIGURED',
        provider: null,
        reason:
          'JARVIS requires AI_PROVIDER=groq, AI_API_KEY, and AI_MODEL before it can generate a reply.',
      };
    }

    const baseUrl =
      this.configService.get<string>('ai.baseUrl') ||
      GroqJarvisResponseProvider.DEFAULT_BASE_URL;
    const timeoutMs =
      this.configService.get<number>('ai.requestTimeoutMs') ?? 30_000;

    // Build the messages array: system instructions + conversation context + current user message.
    const messages = [
      {
        role: 'system' as const,
        content: this.buildSystemPrompt(input),
      },
      ...input.context.map(({ role, content }) => ({
        role: (role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
        content,
      })),
    ];

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.7,
          max_tokens: 1024,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status === 429) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason:
            'Groq rate limit reached. Please wait a moment before trying again.',
        };
      }

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: `Groq API returned HTTP ${response.status}. ${errorBody}`.trim(),
        };
      }

      const payload = (await response.json()) as GroqChatResponse;

      if (payload.error) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: `Groq error: ${payload.error.message ?? 'Unknown error'}`,
        };
      }

      const content = payload.choices?.[0]?.message?.content?.trim();

      if (!content) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: 'Groq returned an empty response.',
        };
      }

      return {
        status: 'COMPLETED',
        provider: `groq:${model}`,
        content,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error';

      if (message.includes('TimeoutError') || message.includes('abort')) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: `Groq request timed out after ${timeoutMs}ms.`,
        };
      }

      return {
        status: 'UNAVAILABLE',
        provider: null,
        reason: 'Could not reach the Groq API. Check your internet connection and API key.',
      };
    }
  }

  private buildSystemPrompt(
    input: Parameters<JarvisResponseProvider['respond']>[0],
  ): string {
    return [
      `You are ${input.persona.name} ${input.persona.version}, a personal AI assistant.`,
      ...input.persona.principles,
      'Respond clearly and concisely. State uncertainty when information is unavailable.',
      'Keep responses under 200 words unless the user asks for detail.',
    ].join('\n');
  }
}
