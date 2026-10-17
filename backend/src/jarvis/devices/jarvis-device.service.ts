import { Injectable, UnauthorizedException } from '@nestjs/common';

import { AuditService } from '../../audit/audit.service';
import { UeidService } from '../../common/ueid/ueid.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { EventBusService } from '../../events/event-bus.service';
import { RegisterJarvisDeviceDto } from './dto/register-jarvis-device.dto';

@Injectable()
export class JarvisDeviceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
  ) {}

  async register(userUeid: string, input: RegisterJarvisDeviceDto) {
    const user = await this.prisma.user.findUnique({
      where: { ueid: userUeid },
    });
    if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
      throw new UnauthorizedException(
        'The supplied ASTRA identity is invalid.',
      );
    }

    const device = await this.prisma.jarvisDevice.upsert({
      where: {
        userId_client_deviceId: {
          userId: user.id,
          client: input.client,
          deviceId: input.deviceId,
        },
      },
      create: {
        ueid: this.ueidService.generate('JDEV'),
        userId: user.id,
        client: input.client,
        deviceId: input.deviceId,
        displayName: input.displayName,
        status: 'ACTIVE',
      },
      update: {
        displayName: input.displayName,
        status: 'ACTIVE',
        lastSeenAt: new Date(),
      },
    });

    await this.auditService.record({
      action: 'JARVIS_DEVICE_REGISTERED',
      entityUeid: device.ueid,
      description: 'JARVIS device registered or refreshed.',
      metadata: { client: input.client, userUeid },
    });
    await this.eventBus.publish('jarvis.device.registered', {
      deviceUeid: device.ueid,
      client: input.client,
      userUeid,
    });

    return device;
  }
}
