jest.mock('../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { NotFoundException } from '@nestjs/common';
import { KnowledgeService } from './knowledge.service';

describe('KnowledgeService', () => {
  let service: KnowledgeService;
  let prisma: any;
  let auditService: any;
  let eventBus: any;

  beforeEach(() => {
    prisma = {
      knowledgeSource: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      knowledgeDocument: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
    };

    auditService = { record: jest.fn() };
    eventBus = { publish: jest.fn() };

    service = new KnowledgeService(
      prisma,
      auditService,
      eventBus,
      {
        collectionExists: jest.fn().mockResolvedValue(false),
        ensureCollection: jest.fn(),
        upsertPoint: jest.fn(),
        searchPoints: jest.fn(),
        deletePointsByPayload: jest.fn(),
      } as never,
      { embed: jest.fn().mockReturnValue([0.5, 0.5]) } as never,
      {
        chunk: jest.fn().mockReturnValue([
          { index: 0, content: 'chunk', characterCount: 5, tokenCount: 1 },
        ]),
      } as never,
      { get: jest.fn().mockReturnValue('astra_') } as never,
    );
  });

  it('creates a knowledge source owned by the actor', async () => {
    const source = {
      id: 'source-id',
      ueid: 'KS-001',
      name: 'Notes',
      type: 'FILE',
      ownerUeid: 'USR-001',
    };
    prisma.knowledgeSource.create.mockResolvedValue(source);

    await expect(
      service.createSource('USR-001', {
        name: 'Notes',
        type: 'FILE',
      }),
    ).resolves.toEqual(source);

    expect(prisma.knowledgeSource.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ueid: expect.stringMatching(/^KS-/),
        name: 'Notes',
        type: 'FILE',
        ownerUeid: 'USR-001',
      }),
    });
  });

  it('lists only the actor-owned knowledge sources', async () => {
    prisma.knowledgeSource.findMany.mockResolvedValue([]);

    await service.getSources('USR-001');

    expect(prisma.knowledgeSource.findMany).toHaveBeenCalledWith({
      where: { ownerUeid: 'USR-001' },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('creates a document under an actor-owned source', async () => {
    prisma.knowledgeSource.findFirst.mockResolvedValue({
      id: 'source-id',
      ueid: 'KS-001',
      ownerUeid: 'USR-001',
    });
    prisma.knowledgeDocument.create.mockResolvedValue({
      ueid: 'KD-001',
      title: 'Document',
    });

    await expect(
      service.createDocument('USR-001', 'KS-001', { title: 'Document' }),
    ).resolves.toEqual({ ueid: 'KD-001', title: 'Document' });

    expect(prisma.knowledgeDocument.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ueid: expect.stringMatching(/^KD-/),
        title: 'Document',
        source: { connect: { id: 'source-id' } },
      }),
    });
  });

  it('denies document creation under another actor’s source', async () => {
    prisma.knowledgeSource.findFirst.mockResolvedValue({
      id: 'source-id',
      ueid: 'KS-001',
      ownerUeid: 'USR-002',
    });

    await expect(
      service.createDocument('USR-001', 'KS-001', { title: 'Document' }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.knowledgeDocument.create).not.toHaveBeenCalled();
  });

  it('denies document listing for another actor’s source', async () => {
    prisma.knowledgeSource.findFirst.mockResolvedValue({
      id: 'source-id',
      ueid: 'KS-001',
      ownerUeid: 'USR-002',
    });

    await expect(
      service.getDocuments('USR-001', 'KS-001'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.knowledgeDocument.findMany).not.toHaveBeenCalled();
  });
});
