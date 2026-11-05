import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  JarvisProviderResult,
  JarvisResponseProvider,
} from './contracts/jarvis-turn.types';

/**
 * Ollama-backed JARVIS response provider.
 *
 * Uses Ollama's OpenAI-compatible chat completions endpoint
 * (http://localhost:11434/v1/chat/completions) to run local models
 * for 100% offline, zero-cost inference.
 *
 * Configuration (backend/.env):
 *   AI_PROVIDER=ollama
 *   AI_API_KEY=ollama                              (placeholder, Ollama ignores it)
 *   AI_MODEL=qwen3:8b                              (or llama3.2, mistral, etc.)
 *   AI_BASE_URL=http://localhost:11434/v1           (optional override)
 *   AI_REQUEST_TIMEOUT_MS=60000                     (longer for local inference)
 *
 * Qwen3 note: Qwen3 models run in extended-thinking mode by default.
 * When thinking is active, Ollama puts the chain-of-thought in `reasoning`
 * and leaves `content` empty. We disable thinking via think:false in the
 * request body so JARVIS responses are direct and fast.
 */

interface OllamaChatChoice {
  index: number;
  message?: {
    role?: string;
    /** Final reply. Empty when Qwen3 thinking mode is active (think:true). */
    content?: string;
    /** Qwen3 chain-of-thought — only populated when think:true. */
    reasoning?: string;
  };
  finish_reason?: string;
}

interface OllamaChatResponse {
  choices?: OllamaChatChoice[];
  error?: { message?: string };
}

@Injectable()
export class OllamaJarvisResponseProvider implements JarvisResponseProvider {
  static readonly DEFAULT_BASE_URL = 'http://localhost:11434/v1';

  constructor(private readonly configService: ConfigService) {}

  async respond(
    input: Parameters<JarvisResponseProvider['respond']>[0],
  ): Promise<JarvisProviderResult> {
    const provider = this.configService.get<string>('ai.provider')?.toLowerCase();
    const model = this.configService.get<string>('ai.model');

    if (provider !== 'ollama' || !model) {
      return {
        status: 'NOT_CONFIGURED',
        provider: null,
        reason:
          'JARVIS requires AI_PROVIDER=ollama and AI_MODEL before it can generate a reply using a local model.',
      };
    }

    const baseUrl =
      this.configService.get<string>('ai.baseUrl') ||
      OllamaJarvisResponseProvider.DEFAULT_BASE_URL;
    // Local models may need longer timeouts — default 60s.
    const timeoutMs =
      this.configService.get<number>('ai.requestTimeoutMs') ?? 60_000;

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
          'Content-Type': 'application/json',
          // Ollama ignores the key, but some reverse proxies may require it.
          ...(this.configService.get<string>('ai.apiKey')
            ? { Authorization: `Bearer ${this.configService.get<string>('ai.apiKey')}` }
            : {}),
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.7,
          max_tokens: 1024,
          // Disable Qwen3 extended-thinking so content field is populated.
          // Non-Qwen3 models silently ignore this field.
          think: false,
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
          reason: `Ollama error: ${payload.error.message ?? 'Unknown error'}`,
        };
      }

      const choiceMessage = payload.choices?.[0]?.message;
      const content = (choiceMessage?.content || choiceMessage?.reasoning)?.trim();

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
}
