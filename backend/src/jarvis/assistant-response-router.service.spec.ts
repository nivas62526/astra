import { AssistantResponseRouter } from './assistant-response-router.service';

describe('AssistantResponseRouter', () => {
  const request = {
    conversationUeid: 'CON-001',
    client: 'WEB' as const,
    message: 'Hello',
    context: [],
    persona: { name: 'Test', version: '1', principles: [] },
  };

  it('sends JARVIS only to Groq', async () => {
    const groq = { respond: jest.fn().mockResolvedValue({ status: 'COMPLETED' }) };
    const ollama = { respond: jest.fn() };
    const router = new AssistantResponseRouter(groq as any, ollama as any);

    await router.respond('JARVIS', request);

    expect(groq.respond).toHaveBeenCalledWith(request);
    expect(ollama.respond).not.toHaveBeenCalled();
  });

  it('sends FRIDAY only to Ollama', async () => {
    const groq = { respond: jest.fn() };
    const ollama = { respond: jest.fn().mockResolvedValue({ status: 'COMPLETED' }) };
    const router = new AssistantResponseRouter(groq as any, ollama as any);

    await router.respond('FRIDAY', request);

    expect(ollama.respond).toHaveBeenCalledWith(request);
    expect(groq.respond).not.toHaveBeenCalled();
  });

  it('does not fall back when the selected assistant is unavailable', async () => {
    const unavailable = {
      status: 'UNAVAILABLE' as const,
      provider: null,
      reason: 'Ollama timed out.',
    };
    const groq = { respond: jest.fn() };
    const ollama = { respond: jest.fn().mockResolvedValue(unavailable) };
    const router = new AssistantResponseRouter(groq as any, ollama as any);

    await expect(router.respond('FRIDAY', request)).resolves.toEqual(unavailable);
    expect(groq.respond).not.toHaveBeenCalled();
  });
});
