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
    it('creates a conversation owned by the authenticated actor', async () => {
      const conversation = {
        id: 1,
        ueid: 'CON-001',
        entityType: 'CONVERSATION',
        title: 'ASTRA Chat',
        ownerUeid: 'USR-001',
        status: 'ACTIVE',
        version: 1,
      };

      ueidService.generate.mockReturnValue('CON-001');
      prisma.conversation.create.mockResolvedValue(conversation);

      await expect(service.create('USR-001', 'ASTRA Chat')).resolves.toEqual(
        conversation,
      );

      expect(ueidService.generate).toHaveBeenCalledWith('CON');

      expect(prisma.conversation.create).toHaveBeenCalledWith({
        data: {
          ueid: 'CON-001',
          entityType: 'CONVERSATION',
          title: 'ASTRA Chat',
          ownerUeid: 'USR-001',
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
        ownerUeid: 'USR-001',
        status: 'ACTIVE',
        version: 1,
      };

      ueidService.generate.mockReturnValue('CON-002');
      prisma.conversation.create.mockResolvedValue(conversation);

      await expect(service.create('USR-001')).resolves.toEqual(conversation);

      expect(prisma.conversation.create).toHaveBeenCalledWith({
        data: {
          ueid: 'CON-002',
          entityType: 'CONVERSATION',
          title: null,
          ownerUeid: 'USR-001',
          status: 'ACTIVE',
          version: 1,
        },
      });
    });
  });

  describe('findAll', () => {
    it('returns only the actor-owned, non-soft-deleted conversations', async () => {
      const conversations = [
        { ueid: 'CON-002', status: 'ACTIVE', ownerUeid: 'USR-001' },
        { ueid: 'CON-001', status: 'ACTIVE', ownerUeid: 'USR-001' },
      ];

      prisma.conversation.findMany.mockResolvedValue(conversations);

      await expect(service.findAll('USR-001')).resolves.toEqual(conversations);

      expect(prisma.conversation.findMany).toHaveBeenCalledWith({
        where: {
          ownerUeid: 'USR-001',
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
    it('returns an actor-owned conversation with its active messages', async () => {
      const conversation = {
        id: 1,
        ueid: 'CON-001',
        ownerUeid: 'USR-001',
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

      await expect(
        service.findByUeid('USR-001', 'CON-001'),
      ).resolves.toEqual(conversation);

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

    it('rejects a conversation owned by another actor without leaking existence', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 1,
        ueid: 'CON-001',
        ownerUeid: 'USR-002',
        status: 'ACTIVE',
        messages: [],
      });

      await expect(
        service.findByUeid('USR-001', 'CON-001'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a conversation with no recorded owner', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 1,
        ueid: 'CON-001',
        ownerUeid: null,
        status: 'ACTIVE',
        messages: [],
      });

      await expect(
        service.findByUeid('USR-001', 'CON-001'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a missing conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue(null);

      await expect(
        service.findByUeid('USR-001', 'CON-404'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a soft-deleted conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 1,
        ueid: 'CON-001',
        ownerUeid: 'USR-001',
        status: 'SOFT_DELETED',
        messages: [],
      });

      await expect(
        service.findByUeid('USR-001', 'CON-001'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
