import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../database/prisma/prisma.service';
import { AuthenticatedIdentity, RequiredPermission } from './identity.types';

@Injectable()
export class IdentityService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveActiveIdentity(
    userUeid: string,
  ): Promise<AuthenticatedIdentity> {
    const user = await this.prisma.user.findUnique({
      where: { ueid: userUeid },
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

    if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
      throw new UnauthorizedException(
        'The supplied ASTRA identity is invalid.',
      );
    }

    return {
      ueid: user.ueid,
      username: user.username,
      displayName: user.displayName,
      permissions: user.roles.flatMap(({ role }) =>
        role.permissions.map(
          ({ permission }) => `${permission.resource}:${permission.action}`,
        ),
      ),
    };
  }

  hasPermissions(
    identity: AuthenticatedIdentity,
    requirements: RequiredPermission[],
  ): boolean {
    const granted = new Set(identity.permissions);

    return requirements.every(({ resource, action }) =>
      granted.has(`${resource}:${action}`),
    );
  }
}
