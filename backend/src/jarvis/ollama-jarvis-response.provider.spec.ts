import { ConfigService } from '@nestjs/config';
import { OllamaJarvisResponseProvider } from './ollama-jarvis-response.provider';

describe('OllamaJarvisResponseProvider', () => {
  let configService: Partial<ConfigService>;
  let provider: OllamaJarvisResponseProvider;

  const defaultInput = {
    conversationUeid: 'CON-001',
    client: 'WINDOWS' as const,
    message: 'Hello JARVIS!',
    context: [] as { ueid: string; role: string; content: string }[],
    persona: {
      name: 'JARVIS',
      version: 'JARVIS-PERSONA-1.0',
      principles: ['Be helpful and concise.'],
    },
  };

  beforeEach(() => {
    configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, unknown> = {
          'ai.provider': 'ollama',
          'ai.apiKey': 'ollama',
          'ai.model': 'qwen3:8b',
          'ai.baseUrl': 'http://localhost:11434/v1',
          'ai.requestTimeoutMs': 60000,
        };
        return map[key];
      }),
    };
    provider = new OllamaJarvisResponseProvider(configService as ConfigService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns NOT_CONFIGURED when provider is not ollama', async () => {
    (configService.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'ai.provider') return 'groq';
      return null;
    });

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('NOT_CONFIGURED');
  });

  it('returns NOT_CONFIGURED when model is missing', async () => {
    (configService.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'ai.provider') return 'ollama';
      if (key === 'ai.model') return null;
      return null;
    });

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('NOT_CONFIGURED');
  });

  it('returns COMPLETED with content on successful Ollama response', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: 'Greetings, sir.' },
              finish_reason: 'stop',
            },
          ],
        }),
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse as any);

    const result = await provider.respond(defaultInput);

    expect(result.status).toBe('COMPLETED');
    expect(result).toHaveProperty('content', 'Greetings, sir.');
    expect(result.provider).toBe('ollama:qwen3:8b');
  });

  it('falls back to reasoning if content is empty (Qwen3 thinking mode)', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          choices: [
            {
              index: 0,
              message: {
                role: 'assistant',
                content: '',
                reasoning: 'Here is the reasoned reply.',
              },
              finish_reason: 'stop',
            },
          ],
        }),
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse as any);

    const result = await provider.respond(defaultInput);

    expect(result.status).toBe('COMPLETED');
    expect(result).toHaveProperty('content', 'Here is the reasoned reply.');
  });

  it('returns UNAVAILABLE with helpful command when ECONNREFUSED', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:11434'));

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('UNAVAILABLE');
    expect((result as any).reason).toContain('ollama serve');
  });

  it('returns UNAVAILABLE on timeout error', async () => {
    const timeoutError = new Error('The operation was aborted due to timeout');
    timeoutError.name = 'TimeoutError';
    jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(timeoutError);

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('UNAVAILABLE');
    expect((result as any).reason).toContain('timed out');
  });

  it('sends think: false and qwen3:8b model in request body', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: 'Online and ready.' },
            },
          ],
        }),
    } as any);

    await provider.respond(defaultInput);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe('http://localhost:11434/v1/chat/completions');
    expect(options.method).toBe('POST');

    const body = JSON.parse(options.body);
    expect(body.model).toBe('qwen3:8b');
    expect(body.think).toBe(false);
    expect(body.messages[0].role).toBe('system');
  });
});
