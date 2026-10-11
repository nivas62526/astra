import { AuditService } from './audit.service';

describe('AuditService', () => {
  const prisma = {
    auditLog: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const ueidService = {
    generate: jest.fn(),
  };

  const requestContext = {
    get: jest.fn(),
  };

  let service: AuditService;

  beforeEach(() => {
    jest.clearAllMocks();

    service = new AuditService(
      prisma as any,
      ueidService as any,
      requestContext as any,
    );

    ueidService.generate.mockReturnValue(
      'AUD-test-001',
    );
  });

  it('records an audit event with request context', async () => {
    requestContext.get.mockReturnValue({
      actorUeid: 'USR-test-001',
      requestId: 'REQ-test-001',
      traceId: 'TRC-test-001',
    });

    prisma.auditLog.create.mockResolvedValue({
      ueid: 'AUD-test-001',
    });

    await service.record({
      action: 'CREATE',
      entityUeid: 'DOC-test-001',
      description: 'Created test document',
      metadata: {
        source: 'test',
      },
    });

    expect(ueidService.generate).toHaveBeenCalledWith('AUD');

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ueid: 'AUD-test-001',
        entityType: 'AUDIT_LOG',
        action: 'CREATE',
        actor: 'USR-test-001',
        entityUeid: 'DOC-test-001',
        description: 'Created test document',
        metadata: expect.objectContaining({
          source: 'test',
          requestId: 'REQ-test-001',
          traceId: 'TRC-test-001',
        }),
      }),
    });
  });

  it('uses SYSTEM when no actor is available', async () => {
    requestContext.get.mockReturnValue(undefined);

    prisma.auditLog.create.mockResolvedValue({
      ueid: 'AUD-test-002',
    });

    await service.record({
      action: 'SYSTEM_EVENT',
      entityUeid: 'DOC-test-001',
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actor: 'SYSTEM',
      }),
    });
  });

  it('uses explicit actor over request context actor', async () => {
    requestContext.get.mockReturnValue({
      actorUeid: 'USR-context',
      requestId: 'REQ-test',
      traceId: 'TRC-test',
    });

    prisma.auditLog.create.mockResolvedValue({});

    await service.record({
      action: 'UPDATE',
      entityUeid: 'DOC-test',
      actor: 'USR-explicit',
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actor: 'USR-explicit',
      }),
    });
  });

  it('clamps recent audit limit between 1 and 500', async () => {
    prisma.auditLog.findMany.mockResolvedValue([]);

    await service.findRecent(0);
    await service.findRecent(1000);

    expect(prisma.auditLog.findMany).toHaveBeenNthCalledWith(
      1,
      {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    );

    expect(prisma.auditLog.findMany).toHaveBeenNthCalledWith(
      2,
      {
        orderBy: { createdAt: 'desc' },
        take: 500,
      },
    );
  });
});
