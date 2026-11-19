import { UnauthorizedException } from '@nestjs/common';

import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: any;
  let identityService: any;
  let auditService: any;

  const identity = {
    ueid: 'USR-OWNER',
    username: 'owner',
    displayName: 'Owner',
    permissions: ['conversation:READ'],
  };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      userCredential: { upsert: jest.fn().mockResolvedValue({}) },
      authSession: {
        create: jest.fn().mockResolvedValue({ ueid: 'SES-001' }),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn(),
      },
    };
    identityService = {
      resolveActiveIdentity: jest.fn().mockResolvedValue(identity),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new AuthService(
      prisma,
      identityService,
      auditService,
      {
        get: jest.fn((key: string, fallback: unknown) => {
          if (key === 'security.auth.sessionTtlMinutes') return 720;
          if (key === 'security.auth.allowHeaderIdentity') return true;
          return fallback;
        }),
      } as never,
    );
  });

  async function provisionAndEnableLogin(password: string) {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      ueid: identity.ueid,
      username: identity.username,
      status: 'ACTIVE',
      deletedAt: null,
    });
    await service.setPassword(identity.username, password);

    const credential =
      prisma.userCredential.upsert.mock.calls[0][0].create
        .passwordHash;

    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      ueid: identity.ueid,
      username: identity.username,
      status: 'ACTIVE',
      deletedAt: null,
      credential: { passwordHash: credential },
    });

    return credential;
  }

  it('stores a scrypt hash rather than the password', async () => {
    const credential = await provisionAndEnableLogin(
      'correct horse battery staple',
    );

    expect(credential).toMatch(/^scrypt\$/);
    expect(credential).not.toContain('correct horse battery staple');
  });

  it('issues a session for valid credentials and never returns the hash', async () => {
    await provisionAndEnableLogin('correct horse battery staple');

    const result = await service.login(
      identity.username,
      'correct horse battery staple',
      'WEB',
    );

    expect(result.token).toMatch(/^ast_/);
    expect(result.user.ueid).toBe(identity.ueid);
    expect(JSON.stringify(result)).not.toContain('scrypt$');
    expect(prisma.authSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userUeid: identity.ueid,
        client: 'WEB',
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    });
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_SESSION_CREATED' }),
    );
  });

  it('rejects a wrong password with a generic error and records the failure', async () => {
    await provisionAndEnableLogin('correct horse battery staple');

    await expect(
      service.login(identity.username, 'wrong password', 'WEB'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_LOGIN_FAILED' }),
    );
  });

  it('rejects unknown users without revealing whether the username exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.login('missing.user', 'some password', 'WEB'),
    ).rejects.toThrow('Invalid username or password.');
  });

  it('resolves a live session and rejects revoked sessions', async () => {
    await provisionAndEnableLogin('correct horse battery staple');
    const login = await service.login(
      identity.username,
      'correct horse battery staple',
      'WEB',
    );
    const tokenHash = prisma.authSession.create.mock.calls[0][0].data.tokenHash;

    prisma.authSession.findUnique.mockResolvedValue({
      id: 'session-id',
      ueid: 'SES-001',
      userUeid: identity.ueid,
      tokenHash,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(service.resolveSession(login.token)).resolves.toEqual(
      expect.objectContaining({ sessionUeid: 'SES-001', user: identity }),
    );

    prisma.authSession.findUnique.mockResolvedValue({
      id: 'session-id',
      ueid: 'SES-001',
      userUeid: identity.ueid,
      tokenHash,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(service.resolveSession(login.token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('revokes device-bound sessions by device UEID', async () => {
    prisma.authSession.updateMany.mockResolvedValue({ count: 2 });

    await expect(service.revokeDeviceSessions('JDEV-001')).resolves.toBe(2);
    expect(prisma.authSession.updateMany).toHaveBeenCalledWith({
      where: { deviceUeid: 'JDEV-001', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
