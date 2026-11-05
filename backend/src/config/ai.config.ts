import { registerAs } from '@nestjs/config';

export default registerAs('ai', () => ({
  provider: process.env.AI_PROVIDER ?? null,
  apiKey: process.env.AI_API_KEY ?? null,
  model: process.env.AI_MODEL ?? null,
  baseUrl: process.env.AI_BASE_URL ?? null,
  speechToTextModel:
    process.env.AI_SPEECH_TO_TEXT_MODEL ?? 'whisper-large-v3-turbo',
  requestTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS ?? 30_000),
}));
