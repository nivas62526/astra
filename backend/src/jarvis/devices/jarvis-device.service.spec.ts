jest.mock('../../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { JarvisDeviceService } from './jarvis-device.service';

describe('JarvisDeviceService', () => {
  it('registers an authenticated device without storing a secret in the device record', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-id',
          ueid: 'USR-001',
          status: 'ACTIVE',
          deletedAt: null,
        }),
      },
      jarvisDevice: {
        upsert: jest.fn().mockResolvedValue({ ueid: 'JDEV-001' }),
      },
    };
    const ueidService = { generate: jest.fn().mockReturnValue('JDEV-001') };
    const auditService = { record: jest.fn() };
    const eventBus = { publish: jest.fn() };
    const service = new JarvisDeviceService(
      prisma as never,
      ueidService as never,
      auditService as never,
      eventBus as never,
    );

    await expect(
      service.register('USR-001', {
        client: 'ANDROID',
        deviceId: 'android-installation-001',
        displayName: 'Lakshmi phone',
      }),
    ).resolves.toEqual({ ueid: 'JDEV-001' });

    expect(prisma.jarvisDevice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.not.objectContaining({ secret: expect.anything() }),
        update: expect.objectContaining({ status: 'ACTIVE' }),
      }),
    );
  });
});
