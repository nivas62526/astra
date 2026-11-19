import { registerAs } from '@nestjs/config';

/**
 * Agent routing is deliberately fixed. JARVIS uses Groq and FRIDAY uses the
 * local Ollama service; neither runtime can silently fall back to the other.
 * The legacy AI_* variables remain a migration path for one existing provider
 * configuration, but are no longer used to select an agent at runtime.
 *
 * The legacy values must be read inside the factory. `registerAs` stores this
 * function and ConfigModule invokes it only after `.env` has been loaded into
 * process.env; reading them at module scope would see an empty environment and
 * silently leave JARVIS unconfigured.
 */
export default registerAs('ai', () => {
  const legacyProvider = process.env.AI_PROVIDER?.toLowerCase() ?? null;
  const legacyTimeout = Number(process.env.AI_REQUEST_TIMEOUT_MS ?? 30_000);

  return {
    agents: {
      jarvis: {
        provider: 'groq' as const,
        apiKey:
          process.env.JARVIS_GROQ_API_KEY ??
          (legacyProvider === 'groq' ? process.env.AI_API_KEY ?? null : null),
        model:
          process.env.JARVIS_GROQ_MODEL ??
          (legacyProvider === 'groq' ? process.env.AI_MODEL ?? null : null),
        baseUrl:
          process.env.JARVIS_GROQ_BASE_URL ??
          (legacyProvider === 'groq'
            ? process.env.AI_BASE_URL ?? null
            : 'https://api.groq.com/openai/v1'),
        requestTimeoutMs: Number(
          process.env.JARVIS_GROQ_TIMEOUT_MS ??
            (legacyProvider === 'groq' ? legacyTimeout : 30_000),
        ),
      },
      friday: {
        provider: 'ollama' as const,
        apiKey:
          process.env.FRIDAY_OLLAMA_API_KEY ??
          (legacyProvider === 'ollama' ? process.env.AI_API_KEY ?? null : null),
        model:
          process.env.FRIDAY_OLLAMA_MODEL ??
          (legacyProvider === 'ollama'
            ? process.env.AI_MODEL ?? null
            : 'qwen3:8b'),
        baseUrl:
          process.env.FRIDAY_OLLAMA_BASE_URL ??
          (legacyProvider === 'ollama'
            ? process.env.AI_BASE_URL ?? null
            : 'http://127.0.0.1:11434/v1'),
        requestTimeoutMs: Number(
          process.env.FRIDAY_OLLAMA_TIMEOUT_MS ??
            (legacyProvider === 'ollama' ? legacyTimeout : 90_000),
        ),
      },
    },
    speechToText: {
      provider: 'groq' as const,
      apiKey:
        process.env.SPEECH_TO_TEXT_GROQ_API_KEY ??
        process.env.JARVIS_GROQ_API_KEY ??
        (legacyProvider === 'groq' ? process.env.AI_API_KEY ?? null : null),
      model:
        process.env.SPEECH_TO_TEXT_GROQ_MODEL ??
        process.env.AI_SPEECH_TO_TEXT_MODEL ??
        'whisper-large-v3-turbo',
      baseUrl:
        process.env.SPEECH_TO_TEXT_GROQ_BASE_URL ??
        process.env.JARVIS_GROQ_BASE_URL ??
        (legacyProvider === 'groq'
          ? process.env.AI_BASE_URL ?? null
          : 'https://api.groq.com/openai/v1'),
      requestTimeoutMs: Number(
        process.env.SPEECH_TO_TEXT_TIMEOUT_MS ??
          process.env.JARVIS_GROQ_TIMEOUT_MS ??
          (legacyProvider === 'groq' ? legacyTimeout : 30_000),
      ),
    },
  };
});
