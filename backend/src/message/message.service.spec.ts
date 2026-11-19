jest.mock('../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));
import { NotFoundException } from '@nestjs/common';
import { MessageService } from './message.service';

describe('MessageService', () => {
  let service: MessageService;
  let prisma: any;
  let ueidService: any;
  let auditService: any;
  let eventBus: any;

  beforeEach(() => {
    prisma = {
      conversation: {
        findUnique: jest.fn(),
      },
      message: {
        create: jest.fn(),
        findMany: jest.fn(),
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

    service = new MessageService(
      prisma,
      ueidService,
      auditService,
      eventBus,
    );
  });

  describe('create', () => {
    it('creates a message for an actor-owned active conversation', async () => {
      const conversation = {
        id: 10,
        ueid: 'CON-001',
        ownerUeid: 'USR-001',
        status: 'ACTIVE',
      };

      const message = {
        id: 20,
        ueid: 'MSG-001',
        entityType: 'MESSAGE',
        conversationId: 10,
        role: 'user',
        content: 'Hello ASTRA',
        status: 'ACTIVE',
        version: 1,
      };

      prisma.conversation.findUnique.mockResolvedValue(conversation);
      ueidService.generate.mockReturnValue('MSG-001');
      prisma.message.create.mockResolvedValue(message);

      await expect(
        service.create('USR-001', 'CON-001', 'user', 'Hello ASTRA'),
      ).resolves.toEqual(message);

      expect(prisma.conversation.findUnique).toHaveBeenCalledWith({
        where: {
          ueid: 'CON-001',
        },
      });

      expect(ueidService.generate).toHaveBeenCalledWith('MSG');

      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          ueid: 'MSG-001',
          entityType: 'MESSAGE',
          conversationId: 10,
          role: 'user',
          content: 'Hello ASTRA',
          status: 'ACTIVE',
          version: 1,
        },
      });

      expect(auditService.record).toHaveBeenCalledWith({
        action: 'MESSAGE_CREATED',
        entityUeid: 'MSG-001',
        description: 'Message created.',
        metadata: {
          conversationUeid: 'CON-001',
        },
      });

      expect(eventBus.publish).toHaveBeenCalledWith(
        'message.created',
        {
          messageUeid: 'MSG-001',
          conversationUeid: 'CON-001',
        },
      );
    });

    it('rejects a message for another actor’s conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 10,
        ueid: 'CON-001',
        ownerUeid: 'USR-002',
        status: 'ACTIVE',
      });

      await expect(
        service.create('USR-001', 'CON-001', 'user', 'Hello'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(ueidService.generate).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('rejects a message for a missing conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue(null);

      await expect(
        service.create('USR-001', 'CON-404', 'user', 'Hello'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(ueidService.generate).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('rejects a message for a soft-deleted conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 10,
        ueid: 'CON-001',
        ownerUeid: 'USR-001',
        status: 'SOFT_DELETED',
      });

      await expect(
        service.create('USR-001', 'CON-001', 'user', 'Hello'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(ueidService.generate).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('returns active messages ordered oldest first', async () => {
      const conversation = {
        id: 10,
        ueid: 'CON-001',
        ownerUeid: 'USR-001',
        status: 'ACTIVE',
      };

      const messages = [
        {
          ueid: 'MSG-001',
          status: 'ACTIVE',
          content: 'First',
        },
        {
          ueid: 'MSG-002',
          status: 'ACTIVE',
          content: 'Second',
        },
      ];

      prisma.conversation.findUnique.mockResolvedValue(conversation);
      prisma.message.findMany.mockResolvedValue(messages);

      await expect(
        service.findAll('USR-001', 'CON-001'),
      ).resolves.toEqual(messages);

      expect(prisma.message.findMany).toHaveBeenCalledWith({
        where: {
          conversationId: 10,
          status: {
            not: 'SOFT_DELETED',
          },
        },
        orderBy: {
          createdAt: 'asc',
        },
      });
    });

    it('rejects reading another actor’s conversation messages', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 10,
        ueid: 'CON-001',
        ownerUeid: 'USR-002',
        status: 'ACTIVE',
      });

      await expect(
        service.findAll('USR-001', 'CON-001'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.message.findMany).not.toHaveBeenCalled();
    });

    it('rejects reading messages from a missing conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue(null);

      await expect(
        service.findAll('USR-001', 'CON-404'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.message.findMany).not.toHaveBeenCalled();
    });

    it('rejects reading messages from a soft-deleted conversation', async () => {
      prisma.conversation.findUnique.mockResolvedValue({
        id: 10,
        ueid: 'CON-001',
        ownerUeid: 'USR-001',
        status: 'SOFT_DELETED',
      });

      await expect(
        service.findAll('USR-001', 'CON-001'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.message.findMany).not.toHaveBeenCalled();
    });
  });
});
