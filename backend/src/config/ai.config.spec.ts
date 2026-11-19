import aiConfig from './ai.config';

const MANAGED_KEYS = [
  'AI_PROVIDER',
  'AI_API_KEY',
  'AI_MODEL',
  'AI_BASE_URL',
  'AI_REQUEST_TIMEOUT_MS',
  'JARVIS_GROQ_API_KEY',
  'JARVIS_GROQ_MODEL',
  'JARVIS_GROQ_BASE_URL',
  'JARVIS_GROQ_TIMEOUT_MS',
  'FRIDAY_OLLAMA_API_KEY',
  'FRIDAY_OLLAMA_MODEL',
  'FRIDAY_OLLAMA_BASE_URL',
  'FRIDAY_OLLAMA_TIMEOUT_MS',
  'SPEECH_TO_TEXT_GROQ_API_KEY',
  'SPEECH_TO_TEXT_GROQ_MODEL',
  'SPEECH_TO_TEXT_GROQ_BASE_URL',
  'SPEECH_TO_TEXT_TIMEOUT_MS',
] as const;

describe('aiConfig legacy migration', () => {
  const saved = new Map<string, string | undefined>();

  beforeEach(() => {
    for (const key of MANAGED_KEYS) {
      saved.set(key, process.env[key]);
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of MANAGED_KEYS) {
      const value = saved.get(key);
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    saved.clear();
  });

  it('maps the legacy Groq configuration into JARVIS and speech-to-text', () => {
    process.env.AI_PROVIDER = 'groq';
    process.env.AI_API_KEY = 'legacy-key';
    process.env.AI_MODEL = 'legacy-model';
    process.env.AI_BASE_URL = 'https://legacy.example/v1';
    process.env.AI_REQUEST_TIMEOUT_MS = '12345';

    const config = aiConfig();

    expect(config.agents.jarvis).toMatchObject({
      apiKey: 'legacy-key',
      model: 'legacy-model',
      baseUrl: 'https://legacy.example/v1',
      requestTimeoutMs: 12345,
    });
    expect(config.speechToText).toMatchObject({
      apiKey: 'legacy-key',
      baseUrl: 'https://legacy.example/v1',
      requestTimeoutMs: 12345,
    });
  });

  it('keeps FRIDAY on the local Ollama default when legacy provider is Groq', () => {
    process.env.AI_PROVIDER = 'groq';
    process.env.AI_API_KEY = 'legacy-key';
    process.env.AI_MODEL = 'legacy-model';
    process.env.AI_BASE_URL = 'https://legacy.example/v1';

    const config = aiConfig();

    expect(config.agents.friday).toMatchObject({
      provider: 'ollama',
      apiKey: null,
      model: 'qwen3:8b',
      baseUrl: 'http://127.0.0.1:11434/v1',
    });
  });

  it('prefers explicit named-agent settings over the legacy migration values', () => {
    process.env.AI_PROVIDER = 'groq';
    process.env.AI_API_KEY = 'legacy-key';
    process.env.AI_MODEL = 'legacy-model';
    process.env.JARVIS_GROQ_API_KEY = 'explicit-key';
    process.env.JARVIS_GROQ_MODEL = 'explicit-model';
    process.env.JARVIS_GROQ_TIMEOUT_MS = '5000';
    process.env.FRIDAY_OLLAMA_MODEL = 'llama3.2:3b';

    const config = aiConfig();

    expect(config.agents.jarvis).toMatchObject({
      apiKey: 'explicit-key',
      model: 'explicit-model',
      requestTimeoutMs: 5000,
    });
    expect(config.agents.friday.model).toBe('llama3.2:3b');
  });

  it('does not reuse a non-Groq legacy key for JARVIS', () => {
    process.env.AI_PROVIDER = 'ollama';
    process.env.AI_API_KEY = 'local-key';
    process.env.AI_MODEL = 'legacy-model';

    const config = aiConfig();

    expect(config.agents.jarvis.apiKey).toBeNull();
    expect(config.agents.jarvis.model).toBeNull();
    expect(config.agents.friday.apiKey).toBe('local-key');
    expect(config.agents.friday.model).toBe('legacy-model');
  });
});
