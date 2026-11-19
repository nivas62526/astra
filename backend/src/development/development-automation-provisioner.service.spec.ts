import { BadRequestException } from '@nestjs/common';

jest.mock('../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { DevelopmentAutomationProvisionerService } from './development-automation-provisioner.service';

describe('DevelopmentAutomationProvisionerService', () => {
  const input = {
    username: 'desktop.verifier',
    displayName: 'Desktop Verifier',
    deviceId: 'windows-installation-001',
    deviceDisplayName: 'Local Windows',
  };

  function createService(environment = 'development') {
    const transaction = {
      role: { upsert: jest.fn().mockResolvedValue({ id: 'role-id' }) },
      permission: {
        upsert: jest.fn().mockResolvedValue({ id: 'permission-id' }),
      },
      rolePermission: { upsert: jest.fn().mockResolvedValue({}) },
      user: {
        upsert: jest.fn().mockResolvedValue({
          id: 'user-id',
          ueid: 'USR-development',
        }),
      },
      userRole: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };
    const identity = {
      resolveActiveIdentity: jest.fn().mockResolvedValue({
        permissions: [
          'jarvis:WRITE',
          'automation:AUTOMATE',
          'conversation:READ',
          'conversation:WRITE',
          'knowledge:READ',
          'knowledge:WRITE',
          'market:READ',
          'trade:READ',
          'trade:WRITE',
        ],
      }),
      hasPermissions: jest.fn().mockReturnValue(true),
    };
    const device = {
      register: jest.fn().mockResolvedValue({ ueid: 'JDEV-development' }),
    };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const service = new DevelopmentAutomationProvisionerService(
      { getOrThrow: jest.fn().mockReturnValue(environment) } as never,
      prisma as never,
      { generate: jest.fn((prefix: string) => `${prefix}-generated`) } as never,
      identity as never,
      device as never,
      audit as never,
    );
    return { service, prisma, transaction, identity, device, audit };
  }

  it('provisions only the required role permissions, then registers and verifies the Windows device', async () => {
    const { service, transaction, device, identity, audit } = createService();

    await expect(service.provision(input)).resolves.toEqual({
      actorUeid: 'USR-development',
      deviceUeid: 'JDEV-development',
    });

    expect(transaction.permission.upsert).toHaveBeenCalledTimes(9);
    expect(transaction.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { username: input.username } }),
    );
    expect(device.register).toHaveBeenCalledWith('USR-development', {
      client: 'WINDOWS',
      deviceId: input.deviceId,
      displayName: input.deviceDisplayName,
    });
    expect(identity.resolveActiveIdentity).toHaveBeenCalledWith('USR-development');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'LOCAL_DEVELOPMENT_AUTOMATION_PROVISIONED',
        entityUeid: 'USR-development',
      }),
    );
  });

  it('refuses provisioning outside the development environment', async () => {
    const { service } = createService('production');

    await expect(service.provision(input)).rejects.toBeInstanceOf(BadRequestException);
  });
});
