import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AuditService } from '../audit/audit.service';
import { UeidService } from '../common/ueid/ueid.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { PermissionAction } from '../generated/prisma/client';
import { IdentityService } from '../identity/identity.service';
import { JarvisDeviceService } from '../jarvis/devices/jarvis-device.service';

const DEVELOPMENT_AUTOMATION_ROLE = 'LOCAL_DEVELOPMENT_AUTOMATION';

const REQUIRED_PERMISSIONS = [
  {
    code: 'jarvis:WRITE',
    resource: 'jarvis',
    action: PermissionAction.WRITE,
    description: 'Register and refresh a local JARVIS device.',
  },
  {
    code: 'automation:AUTOMATE',
    resource: 'automation',
    action: PermissionAction.AUTOMATE,
    description: 'Submit and receive local desktop automation tasks.',
  },
  {
    code: 'conversation:READ',
    resource: 'conversation',
    action: PermissionAction.READ,
    description: 'Read conversations and messages owned by the actor.',
  },
  {
    code: 'conversation:WRITE',
    resource: 'conversation',
    action: PermissionAction.WRITE,
    description: 'Create conversations and messages owned by the actor.',
  },
  {
    code: 'knowledge:READ',
    resource: 'knowledge',
    action: PermissionAction.READ,
    description: 'Read knowledge sources and documents owned by the actor.',
  },
  {
    code: 'knowledge:WRITE',
    resource: 'knowledge',
    action: PermissionAction.WRITE,
    description: 'Create knowledge sources and documents owned by the actor.',
  },
  {
    code: 'market:READ',
    resource: 'market',
    action: PermissionAction.READ,
    description: 'Read synthetic or configured market data.',
  },
  {
    code: 'trade:READ',
    resource: 'trade',
    action: PermissionAction.READ,
    description: 'Read boundedly owned trade proposals and risk decisions.',
  },
  {
    code: 'trade:WRITE',
    resource: 'trade',
    action: PermissionAction.WRITE,
    description: 'Submit trade proposals for deterministic risk validation.',
  },
] as const;

export interface DevelopmentAutomationProvisioningInput {
  username: string;
  displayName: string;
  deviceId: string;
  deviceDisplayName?: string;
}

export interface DevelopmentAutomationProvisioningResult {
  actorUeid: string;
  deviceUeid: string;
}

/**
 * Creates the minimum local-only identity and Windows device needed to
 * exercise the desktop automation contract. This service has no controller;
 * it is reachable only from the confirmation-gated development CLI.
 */
@Injectable()
export class DevelopmentAutomationProvisionerService {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly ueidService: UeidService,
    private readonly identityService: IdentityService,
    private readonly jarvisDeviceService: JarvisDeviceService,
    private readonly auditService: AuditService,
  ) {}

  async provision(
    input: DevelopmentAutomationProvisioningInput,
  ): Promise<DevelopmentAutomationProvisioningResult> {
    this.assertDevelopmentEnvironment();
    this.validateInput(input);

    const user = await this.prisma.$transaction(async (transaction) => {
      const role = await transaction.role.upsert({
        where: { name: DEVELOPMENT_AUTOMATION_ROLE },
        create: {
          ueid: this.ueidService.generate('ROL'),
          name: DEVELOPMENT_AUTOMATION_ROLE,
          description:
            'Local development role for verified JARVIS device and automation checks.',
        },
        update: {},
      });

      for (const permissionInput of REQUIRED_PERMISSIONS) {
        const permission = await transaction.permission.upsert({
          where: { code: permissionInput.code },
          create: {
            ueid: this.ueidService.generate('PERM'),
            ...permissionInput,
          },
          update: {},
        });
        await transaction.rolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId: role.id,
              permissionId: permission.id,
            },
          },
          create: { roleId: role.id, permissionId: permission.id },
          update: {},
        });
      }

      const provisionedUser = await transaction.user.upsert({
        where: { username: input.username },
        create: {
          ueid: this.ueidService.generate('USR'),
          username: input.username,
          displayName: input.displayName,
          status: 'ACTIVE',
        },
        update: {
          displayName: input.displayName,
          status: 'ACTIVE',
          deletedAt: null,
        },
      });

      await transaction.userRole.upsert({
        where: {
          userId_roleId: {
            userId: provisionedUser.id,
            roleId: role.id,
          },
        },
        create: { userId: provisionedUser.id, roleId: role.id },
        update: {},
      });

      return provisionedUser;
    });

    const device = await this.jarvisDeviceService.register(user.ueid, {
      client: 'WINDOWS',
      deviceId: input.deviceId,
      displayName: input.deviceDisplayName,
    });
    const identity = await this.identityService.resolveActiveIdentity(user.ueid);
    if (
      !this.identityService.hasPermissions(identity, [
        { resource: 'jarvis', action: 'WRITE' },
        { resource: 'automation', action: 'AUTOMATE' },
        { resource: 'conversation', action: 'READ' },
        { resource: 'conversation', action: 'WRITE' },
        { resource: 'knowledge', action: 'READ' },
        { resource: 'knowledge', action: 'WRITE' },
        { resource: 'market', action: 'READ' },
        { resource: 'trade', action: 'READ' },
        { resource: 'trade', action: 'WRITE' },
      ])
    ) {
      throw new Error('Provisioned identity is missing required permissions.');
    }

    await this.auditService.record({
      action: 'LOCAL_DEVELOPMENT_AUTOMATION_PROVISIONED',
      entityUeid: user.ueid,
      description:
        'Local development identity and Windows device were provisioned for desktop automation verification.',
      metadata: {
        deviceUeid: device.ueid,
        permissions: REQUIRED_PERMISSIONS.map(({ code }) => code),
      },
    });

    return { actorUeid: user.ueid, deviceUeid: device.ueid };
  }

  private assertDevelopmentEnvironment(): void {
    if (this.configService.getOrThrow<string>('app.environment') !== 'development') {
      throw new BadRequestException(
        'Development automation provisioning is available only when NODE_ENV=development.',
      );
    }
  }

  private validateInput(input: DevelopmentAutomationProvisioningInput): void {
    if (!/^[A-Za-z0-9._-]{3,100}$/.test(input.username)) {
      throw new BadRequestException(
        'username must contain 3-100 letters, numbers, dots, underscores, or hyphens.',
      );
    }
    if (!input.displayName.trim() || input.displayName.length > 150) {
      throw new BadRequestException('displayName must contain 1-150 characters.');
    }
    if (!input.deviceId.trim() || input.deviceId.length < 10 || input.deviceId.length > 200) {
      throw new BadRequestException('deviceId must contain 10-200 characters.');
    }
    if (input.deviceDisplayName && input.deviceDisplayName.length > 150) {
      throw new BadRequestException('deviceDisplayName must contain at most 150 characters.');
    }
  }
}
