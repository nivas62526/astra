jest.mock('../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { JarvisService } from './jarvis.service';

describe('JarvisService', () => {
  let service: JarvisService;
  let conversationService: any;
  let messageService: any;
  let contextService: any;
  let personaService: any;
  let ueidService: any;
  let auditService: any;
  let eventBus: any;
  let responseRouter: any;

  beforeEach(() => {
    conversationService = {
      create: jest.fn(),
      findByUeid: jest.fn(),
    };
    messageService = {
      create: jest.fn(),
    };
    contextService = {
      build: jest.fn().mockResolvedValue([]),
    };
    personaService = {
      getPersona: jest.fn().mockReturnValue({
        name: 'JARVIS',
        version: 'JARVIS-PERSONA-1.0',
        principles: [],
      }),
    };
    ueidService = {
      generate: jest.fn().mockReturnValue('JTURN-001'),
    };
    auditService = {
      record: jest.fn(),
    };
    eventBus = {
      publish: jest.fn(),
    };
    responseRouter = {
      respond: jest.fn(),
    };

    service = new JarvisService(
      conversationService,
      messageService,
      contextService,
      personaService,
      ueidService,
      auditService,
      eventBus,
      responseRouter,
    );
  });

  it('creates a conversation, persists the user turn, and reports an unavailable provider explicitly', async () => {
    const conversation = { ueid: 'CON-001' };
    const userMessage = { ueid: 'MSG-001', role: 'user' };

    conversationService.create.mockResolvedValue(conversation);
    messageService.create.mockResolvedValue(userMessage);
    responseRouter.respond.mockResolvedValue({
      status: 'NOT_CONFIGURED',
      provider: null,
      reason: 'No provider configured.',
    });

    await expect(
      service.submitTurn('USR-001', {
        conversationTitle: 'Morning briefing',
        message: 'What is on my agenda?',
        client: 'ANDROID',
      }),
    ).resolves.toEqual({
      version: 'JARVIS-TURN-1.0',
      agent: 'JARVIS',
      status: 'ACCEPTED',
      turnUeid: 'JTURN-001',
      conversationUeid: 'CON-001',
      userMessage,
      assistant: {
        status: 'NOT_CONFIGURED',
        provider: null,
        message: null,
      },
      limitations: ['No provider configured.'],
    });

    expect(conversationService.create).toHaveBeenCalledWith(
      'USR-001',
      'Morning briefing',
      'ASTRA_AGENT:JARVIS',
    );
    expect(messageService.create).toHaveBeenCalledWith(
      'USR-001',
      'CON-001',
      'user',
      'What is on my agenda?',
      'ASTRA_AGENT:JARVIS',
    );
    expect(auditService.record).toHaveBeenCalledWith({
      action: 'JARVIS_TURN_ACCEPTED',
      entityUeid: 'JTURN-001',
      description: 'JARVIS conversation turn accepted.',
      metadata: {
        client: 'ANDROID',
        agent: 'JARVIS',
        conversationUeid: 'CON-001',
        userMessageUeid: 'MSG-001',
      },
    });
    expect(eventBus.publish).toHaveBeenCalledWith('jarvis.turn.accepted', {
      turnUeid: 'JTURN-001',
      client: 'ANDROID',
      agent: 'JARVIS',
      conversationUeid: 'CON-001',
      userMessageUeid: 'MSG-001',
    });
    expect(responseRouter.respond).toHaveBeenCalledWith('JARVIS', {
      conversationUeid: 'CON-001',
      client: 'ANDROID',
      message: 'What is on my agenda?',
      context: [],
      persona: {
        name: 'JARVIS',
        version: 'JARVIS-PERSONA-1.0',
        principles: [],
      },
    });
  });

  it('uses an existing conversation and persists a provider response when one is available', async () => {
    const conversation = { ueid: 'CON-001', source: 'ASTRA_AGENT:FRIDAY' };
    const userMessage = { ueid: 'MSG-001', role: 'user' };
    const assistantMessage = { ueid: 'MSG-002', role: 'assistant' };

    conversationService.findByUeid.mockResolvedValue(conversation);
    messageService.create
      .mockResolvedValueOnce(userMessage)
      .mockResolvedValueOnce(assistantMessage);
    responseRouter.respond.mockResolvedValue({
      status: 'COMPLETED',
      provider: 'test-provider',
      content: 'Your meeting starts at 10 AM.',
    });

    await expect(
      service.submitTurn('USR-001', {
        conversationUeid: 'CON-001',
        agent: 'FRIDAY',
        message: 'When is my meeting?',
        client: 'WINDOWS',
      }),
    ).resolves.toMatchObject({
      status: 'COMPLETED',
      agent: 'FRIDAY',
      conversationUeid: 'CON-001',
      assistant: {
        status: 'COMPLETED',
        provider: 'test-provider',
        message: assistantMessage,
      },
      limitations: [],
    });

    expect(conversationService.create).not.toHaveBeenCalled();
    expect(conversationService.findByUeid).toHaveBeenCalledWith(
      'USR-001',
      'CON-001',
    );
    expect(messageService.create).toHaveBeenNthCalledWith(
      1,
      'USR-001',
      'CON-001',
      'user',
      'When is my meeting?',
      'ASTRA_AGENT:FRIDAY',
    );
    expect(messageService.create).toHaveBeenNthCalledWith(
      2,
      'USR-001',
      'CON-001',
      'assistant',
      'Your meeting starts at 10 AM.',
      'ASTRA_AGENT:FRIDAY',
    );
    expect(eventBus.publish).toHaveBeenCalledWith('jarvis.turn.completed', {
      turnUeid: 'JTURN-001',
      conversationUeid: 'CON-001',
      agent: 'FRIDAY',
      assistantMessageUeid: 'MSG-002',
      provider: 'test-provider',
    });
  });

  it('rejects an attempt to send FRIDAY through a JARVIS conversation', async () => {
    conversationService.findByUeid.mockResolvedValue({
      ueid: 'CON-001',
      source: 'ASTRA_AGENT:JARVIS',
    });

    await expect(
      service.submitTurn('USR-001', {
        conversationUeid: 'CON-001',
        agent: 'FRIDAY',
        message: 'Hello',
        client: 'WEB',
      }),
    ).rejects.toThrow('cannot be shared');

    expect(responseRouter.respond).not.toHaveBeenCalled();
    expect(messageService.create).not.toHaveBeenCalled();
  });
});
