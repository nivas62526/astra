jest.mock('../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { NotFoundException } from '@nestjs/common';
import { ConversationService } from './conversation.service';

describe('ConversationService', () => {
  let service: ConversationService;
  let prisma: any;
  let ueidService: any;
  let auditService: any;
  let eventBus: any;

  beforeEach(() => {
    prisma = {
      conversation: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    ueidService = {
      generate: jest.fn(),
    };

    auditService = {
      record: jest.fn(),
    };

    eventBus = {
      publish: jest.fn(),
    };

    service = new ConversationService(
      prisma,
      ueidService,
      auditService,
      eventBus,
    );
  });

  describe('create', () => {
    it('creates a conversation with the ASTRA foundation metadata', async () => {
      const conversation = {
        id: 1,
        ueid: 'CON-001',
        entityType: 'CONVERSATION',
        title: 'ASTRA Chat',
        status: 'ACTIVE',
        version: 1,
      };

      ueidService.generate.mockReturnValue('CON-001');
      prisma.conversation.create.mockResolvedValue(conversation);

      await expect(service.create('ASTRA Chat')).resolves.toEqual(
        conversation,
      );

      expect(ueidService.generate).toHaveBeenCalledWith('CON');

      expect(prisma.conversation.create).toHaveBeenCalledWith({
        data: {
          ueid: 'CON-001',
          entityType: 'CONVERSATION',
          title: 'ASTRA Chat',
          status: 'ACTIVE',
          version: 1,
        },
      });

      expect(auditService.record).toHaveBeenCalledWith({
        action: 'CONVERSATION_CREATED',
        entityUeid: 'CON-001',
        description: 'Conversation created.',
      });

      expect(eventBus.publish).toHaveBeenCalledWith(
        'conversation.created',
        {
          conversationUeid: 'CON-001',
        },
      );
    });

    it('creates a conversation with a null title when no title is provided', async () => {
      const conversation = {
        id: 2,
        ueid: 'CON-002',
        entityType: 'CONVERSATION',
        title: null,
        status: 'ACTIVE',
        version: 1,
      };

      ueidService.generate.mockReturnValue('CON-002');
      prisma.conversation.create.mockResolvedValue(conversation);

      await expect(service.create()).resolves.toEqual(conversation);

      expect(prisma.conversation.create).toHaveBeenCalledWith({
        data: {
          ueid: 'CON-002',
          entityType: 'CONVERSATION',
          title: null,
          status: 'ACTIVE',
          version: 1,
        },
      });
    });
  });

  describe('findAll', () => {
    it('returns non-soft-deleted conversations ordered by newest first', async () => {
      const conversations = [
        { ueid: 'CON-002', status: 'ACTIVE' },
        { ueid: 'CON-001', status: 'ACTIVE' },
      ];

      prisma.conversation.findMany.mockResolvedValue(conversations);

      await expect(service.findAll()).resolves.toEqual(conversations);

      expect(prisma.conversation.findMany).toHaveBeenCalledWith({
        where: {
          status: {
            not: 'SOFT_DELETED',
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });
    });
  });

  describe('findByUeid', () => {
    it('returns a conversation with its active messages', async () => {
      const conversation = {
        id: 1,
        ueid: 'CON-001',
        status: 'ACTIVE',
        messages: [
          {
            ueid: 'MSG-001',
            status: 'ACTIVE',
            content: 'Hello',
          },
        ],
      };

      prisma.conversation.findUnique.mockResolvedValue(conversation);

      await expect(service.findByUeid('CON-001')).resolves.toEqual(
        conversation,
      );

      expect(prisma.conversation.findUnique).toHaveBeenCalledWith({
        where: {
          ueid: 'CON-001',
        },
        include: {
          messages: {
            where: {
              status: {
                not: 'SOFT_DELETED',
              },
            },
            orderBy: {
              createdAt: 'asc',
            },
          },
        },
      });
    });

    it('rejects a missing conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue(null);

      await expect(service.findByUeid('CON-404')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('rejects a soft-deleted conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 1,
        ueid: 'CON-001',
        status: 'SOFT_DELETED',
        messages: [],
      });

      await expect(service.findByUeid('CON-001')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});