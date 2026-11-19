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
          'ai.agents.friday.apiKey': 'ollama',
          'ai.agents.friday.model': 'qwen3:8b',
          'ai.agents.friday.baseUrl': 'http://localhost:11434/v1',
          'ai.agents.friday.requestTimeoutMs': 180000,
        };
        return map[key];
      }),
    };
    provider = new OllamaJarvisResponseProvider(configService as ConfigService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns NOT_CONFIGURED when the FRIDAY model is missing', async () => {
    (configService.get as jest.Mock).mockImplementation(() => null);

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('NOT_CONFIGURED');
  });

  it('returns COMPLETED with content on a successful native Ollama response', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          done: true,
          message: { role: 'assistant', content: 'Greetings, sir.' },
        }),
    } as any);

    const result = await provider.respond(defaultInput);

    expect(result.status).toBe('COMPLETED');
    expect(result).toHaveProperty('content', 'Greetings, sir.');
    expect(result.provider).toBe('ollama:qwen3:8b');
  });

  it('falls back to thinking if content is empty', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          done: true,
          message: {
            role: 'assistant',
            content: '',
            thinking: 'Here is the reasoned reply.',
          },
        }),
    } as any);

    const result = await provider.respond(defaultInput);

    expect(result.status).toBe('COMPLETED');
    expect(result).toHaveProperty('content', 'Here is the reasoned reply.');
  });

  it('returns UNAVAILABLE when Ollama returns an error payload', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({ error: 'model is not available' }),
    } as any);

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('UNAVAILABLE');
    expect((result as any).reason).toContain('model is not available');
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

  it('uses the native chat endpoint with thinking disabled and keep-alive', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          done: true,
          message: { role: 'assistant', content: 'Online and ready.' },
        }),
    } as any);

    await provider.respond(defaultInput);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe('http://localhost:11434/api/chat');
    expect(options.method).toBe('POST');

    const body = JSON.parse(options.body);
    expect(body.model).toBe('qwen3:8b');
    expect(body.think).toBe(false);
    expect(body.stream).toBe(false);
    expect(body.keep_alive).toBe('30m');
    expect(body.options.num_predict).toBe(1024);
    expect(body.messages[0].role).toBe('system');
  });

  it('normalizes configured Ollama base URLs to the native chat endpoint', () => {
    expect(
      OllamaJarvisResponseProvider.resolveChatUrl(
        'http://localhost:11434/v1',
      ),
    ).toBe('http://localhost:11434/api/chat');
    expect(
      OllamaJarvisResponseProvider.resolveChatUrl(
        'http://localhost:11434/v1/',
      ),
    ).toBe('http://localhost:11434/api/chat');
    expect(
      OllamaJarvisResponseProvider.resolveChatUrl(
        'http://localhost:11434/api',
      ),
    ).toBe('http://localhost:11434/api/chat');
    expect(
      OllamaJarvisResponseProvider.resolveChatUrl('http://localhost:11434'),
    ).toBe('http://localhost:11434/api/chat');
  });

  it('strips the Qwen3 /think control token from the reply', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          done: true,
          message: { role: 'assistant', content: 'OK /think' },
        }),
    } as any);

    const result = await provider.respond(defaultInput);

    expect(result.status).toBe('COMPLETED');
    expect(result).toHaveProperty('content', 'OK');
  });
});
