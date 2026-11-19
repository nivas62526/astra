import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  JarvisProviderResult,
  JarvisResponseProvider,
} from './contracts/jarvis-turn.types';

/**
 * Ollama-backed FRIDAY response provider.
 *
 * Uses Ollama's native chat endpoint (/api/chat) so Qwen3 thinking can be
 * disabled reliably. The OpenAI-compatible /v1/chat/completions endpoint
 * ignores `think:false` on current Ollama builds and can leave Qwen3
 * generating hidden reasoning tokens for a minute or more. Native chat with
 * `think:false` returns a direct reply in a few seconds on the same hardware.
 *
 * Configuration (backend/.env):
 *   FRIDAY_OLLAMA_MODEL=qwen3:8b                    (or llama3.2, mistral, etc.)
 *   FRIDAY_OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 (optional override)
 *   FRIDAY_OLLAMA_TIMEOUT_MS=180000                 (longer for local inference)
 */

interface OllamaChatMessage {
  role?: string;
  /** Final reply. */
  content?: string;
  /** Qwen3 chain-of-thought, only populated when think:true. */
  thinking?: string;
  reasoning?: string;
}

interface OllamaChatResponse {
  message?: OllamaChatMessage;
  done?: boolean;
  done_reason?: string;
  error?: string;
}

@Injectable()
export class OllamaJarvisResponseProvider implements JarvisResponseProvider {
  static readonly DEFAULT_BASE_URL = 'http://localhost:11434/v1';

  constructor(private readonly configService: ConfigService) {}

  async respond(
    input: Parameters<JarvisResponseProvider['respond']>[0],
  ): Promise<JarvisProviderResult> {
    const model = this.configService.get<string>('ai.agents.friday.model');

    if (!model) {
      return {
        status: 'NOT_CONFIGURED',
        provider: null,
        reason:
          'FRIDAY requires FRIDAY_OLLAMA_MODEL before it can generate a reply using a local model.',
      };
    }

    const baseUrl =
      this.configService.get<string>('ai.agents.friday.baseUrl') ||
      OllamaJarvisResponseProvider.DEFAULT_BASE_URL;
    // Local models may need longer timeouts — default 60s.
    const timeoutMs =
      this.configService.get<number>('ai.agents.friday.requestTimeoutMs') ??
      90_000;

    const chatUrl = OllamaJarvisResponseProvider.resolveChatUrl(baseUrl);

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
      const response = await fetch(chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Ollama ignores the key, but some reverse proxies may require it.
          ...(this.configService.get<string>('ai.agents.friday.apiKey')
            ? {
                Authorization: `Bearer ${this.configService.get<string>(
                  'ai.agents.friday.apiKey',
                )}`,
              }
            : {}),
        },
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          // Native Ollama respects think:false; the OpenAI-compatible
          // endpoint does not reliably do so on current builds.
          think: false,
          // Keep the local model resident between turns. Without this, the
          // first FRIDAY request after an idle period can spend the entire
          // timeout loading a multi-gigabyte model from disk.
          keep_alive: '30m',
          options: {
            temperature: 0.7,
            num_predict: 1024,
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: `Ollama returned HTTP ${response.status}. Is the Ollama service running?`,
        };
      }

      const payload = (await response.json()) as OllamaChatResponse;

      if (payload.error) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: `Ollama error: ${payload.error}`,
        };
      }

      const choiceMessage = payload.message;
      // Qwen3 can append the literal control token "/think" or "/no_think"
      // even when thinking is disabled. Strip it so the spoken reply stays
      // clean; the token is an implementation artifact, not user content.
      const content = (
        choiceMessage?.content ||
        choiceMessage?.thinking ||
        choiceMessage?.reasoning
      )
        ?.replace(/\/no_think\b/gi, '')
        .replace(/\/think\b/gi, '')
        .trim();

      if (!content) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: 'Ollama returned an empty response. Ensure the model is downloaded.',
        };
      }

      return {
        status: 'COMPLETED',
        provider: `ollama:${model}`,
        content,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error';

      if (message.includes('ECONNREFUSED')) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: 'Cannot connect to Ollama. Start it with: ollama serve',
        };
      }

      if (message.includes('TimeoutError') || message.includes('abort')) {
        return {
          status: 'UNAVAILABLE',
          provider: null,
          reason: `Ollama request timed out after ${timeoutMs}ms. The model may need more time or your system resources may be constrained.`,
        };
      }

      return {
        status: 'UNAVAILABLE',
        provider: null,
        reason: 'Could not reach the Ollama service. Ensure it is running locally.',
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

  /**
   * Normalize a configured Ollama base URL to the native chat endpoint.
   * Accepts http://host:11434, .../v1, .../v1/, or .../api and returns
   * http://host:11434/api/chat.
   */
  static resolveChatUrl(baseUrl: string): string {
    const root = baseUrl
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/v1$/i, '')
      .replace(/\/api$/i, '');
    return `${root}/api/chat`;
  }
}
