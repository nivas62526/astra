import { UnauthorizedException } from '@nestjs/common';
import { IdentityService } from './identity.service';

describe('IdentityService', () => {
  let prisma: any;
  let service: IdentityService;

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
      },
    };

    service = new IdentityService(prisma);
  });

  describe('resolveActiveIdentity', () => {
    it('resolves an active identity with flattened permissions', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ueid: 'USR-001',
        username: 'astra',
        displayName: 'ASTRA User',
        status: 'ACTIVE',
        deletedAt: null,
        roles: [
          {
            role: {
              permissions: [
                {
                  permission: {
                    resource: 'conversation',
                    action: 'READ',
                  },
                },
                {
                  permission: {
                    resource: 'conversation',
                    action: 'WRITE',
                  },
                },
              ],
            },
          },
        ],
      });

      await expect(
        service.resolveActiveIdentity('USR-001'),
      ).resolves.toEqual({
        ueid: 'USR-001',
        username: 'astra',
        displayName: 'ASTRA User',
        permissions: ['conversation:READ', 'conversation:WRITE'],
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { ueid: 'USR-001' },
        include: {
          roles: {
            include: {
              role: {
                include: {
                  permissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          },
        },
      });
    });

    it('rejects a missing identity', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.resolveActiveIdentity('USR-404'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects an inactive identity', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ueid: 'USR-002',
        username: 'inactive',
        displayName: 'Inactive User',
        status: 'INACTIVE',
        deletedAt: null,
        roles: [],
      });

      await expect(
        service.resolveActiveIdentity('USR-002'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a soft-deleted identity', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ueid: 'USR-003',
        username: 'deleted',
        displayName: 'Deleted User',
        status: 'ACTIVE',
        deletedAt: new Date(),
        roles: [],
      });

      await expect(
        service.resolveActiveIdentity('USR-003'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('hasPermissions', () => {
    it('requires every declared permission', () => {
      expect(
        service.hasPermissions(
          {
            ueid: 'USR-1',
            username: 'astra',
            displayName: 'ASTRA',
            permissions: ['conversation:READ', 'conversation:WRITE'],
          },
          [
            { resource: 'conversation', action: 'READ' },
            { resource: 'conversation', action: 'WRITE' },
          ],
        ),
      ).toBe(true);
    });

    it('denies a missing permission', () => {
      expect(
        service.hasPermissions(
          {
            ueid: 'USR-1',
            username: 'astra',
            displayName: 'ASTRA',
            permissions: ['conversation:READ'],
          },
          [{ resource: 'conversation', action: 'WRITE' }],
        ),
      ).toBe(false);
    });
  });
});
