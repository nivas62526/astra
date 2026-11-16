import { ConfigService } from '@nestjs/config';
import { GroqJarvisResponseProvider } from './groq-jarvis-response.provider';

describe('GroqJarvisResponseProvider', () => {
  let configService: Partial<ConfigService>;
  let provider: GroqJarvisResponseProvider;

  const defaultInput = {
    conversationUeid: 'CON-001',
    client: 'WINDOWS' as const,
    message: 'What is the time?',
    context: [] as { ueid: string; role: string; content: string }[],
    persona: {
      name: 'JARVIS',
      version: 'JARVIS-PERSONA-1.0',
      principles: ['Be helpful.'],
    },
  };

  beforeEach(() => {
    configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, unknown> = {
          'ai.agents.jarvis.apiKey': 'gsk_test_key',
          'ai.agents.jarvis.model': 'llama-3.3-70b-versatile',
          'ai.agents.jarvis.baseUrl': null,
          'ai.agents.jarvis.requestTimeoutMs': 30000,
        };
        return map[key];
      }),
    };
    provider = new GroqJarvisResponseProvider(configService as ConfigService);
  });

  it('returns NOT_CONFIGURED when the JARVIS API key is missing', async () => {
    (configService.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'ai.agents.jarvis.model') return 'llama-3.3-70b-versatile';
      return null;
    });

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('NOT_CONFIGURED');
  });

  it('returns NOT_CONFIGURED when API key is missing', async () => {
    (configService.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'ai.agents.jarvis.apiKey') return null;
      if (key === 'ai.agents.jarvis.model') return 'llama-3.3-70b-versatile';
      return null;
    });

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('NOT_CONFIGURED');
  });

  it('returns COMPLETED with content on successful Groq response', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: 'It is 3 PM.' },
              finish_reason: 'stop',
            },
          ],
        }),
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse as any);

    const result = await provider.respond(defaultInput);

    expect(result.status).toBe('COMPLETED');
    expect(result).toHaveProperty('content', 'It is 3 PM.');
    expect(result.provider).toBe('groq:llama-3.3-70b-versatile');

    (globalThis.fetch as jest.Mock).mockRestore();
  });

  it('returns UNAVAILABLE on HTTP 429 rate limit', async () => {
    const mockResponse = {
      ok: false,
      status: 429,
      text: () => Promise.resolve('Rate limited'),
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse as any);

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('UNAVAILABLE');
    expect(result).toHaveProperty('reason');
    expect((result as any).reason).toMatch(/rate limit/i);

    (globalThis.fetch as jest.Mock).mockRestore();
  });

  it('returns UNAVAILABLE on network failure', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('UNAVAILABLE');

    (globalThis.fetch as jest.Mock).mockRestore();
  });

  it('returns UNAVAILABLE when Groq returns empty choices', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: () => Promise.resolve({ choices: [] }),
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse as any);

    const result = await provider.respond(defaultInput);
    expect(result.status).toBe('UNAVAILABLE');

    (globalThis.fetch as jest.Mock).mockRestore();
  });

  it('sends correct headers and body to Groq API', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            choices: [
              { index: 0, message: { role: 'assistant', content: 'Reply' } },
            ],
          }),
      } as any);

    await provider.respond(defaultInput);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(options.method).toBe('POST');
    expect(options.headers).toMatchObject({
      Authorization: 'Bearer gsk_test_key',
      'Content-Type': 'application/json',
    });
    const body = JSON.parse(options.body);
    expect(body.model).toBe('llama-3.3-70b-versatile');
    expect(body.messages[0].role).toBe('system');

    fetchSpy.mockRestore();
  });
});
