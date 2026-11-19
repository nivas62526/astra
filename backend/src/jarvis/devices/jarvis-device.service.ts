import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

import { AuditService } from '../../audit/audit.service';
import { UeidService } from '../../common/ueid/ueid.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { EventBusService } from '../../events/event-bus.service';
import { AuthService } from '../../identity/auth.service';
import { RegisterJarvisDeviceDto } from './dto/register-jarvis-device.dto';
import {
  ClaimPairingDto,
  CreatePairingDto,
} from './dto/pair-device.dto';

const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAIRING_CODE_LENGTH = 8;
const PAIRING_TTL_MINUTES = 5;

@Injectable()
export class JarvisDeviceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
    private readonly authService: AuthService,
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

  async createPairing(userUeid: string, input: CreatePairingDto) {
    const user = await this.prisma.user.findUnique({
      where: { ueid: userUeid },
    });
    if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
      throw new UnauthorizedException(
        'The supplied ASTRA identity is invalid.',
      );
    }

    const code = this.generatePairingCode();
    const expiresAt = new Date(
      Date.now() + PAIRING_TTL_MINUTES * 60_000,
    );

    const pairing = await this.prisma.devicePairing.create({
      data: {
        ueid: this.ueidService.generate('PAIR'),
        userUeid,
        codeHash: this.hashPairingCode(code),
        client: input.client,
        // Placeholder until the companion claims the code with its real id.
        deviceId: 'pending',
        expiresAt,
      },
    });

    await this.auditService.record({
      action: 'DEVICE_PAIRING_CREATED',
      entityUeid: pairing.ueid,
      description: 'Short-lived device pairing code created.',
      metadata: { client: input.client, expiresAt: expiresAt.toISOString() },
    });

    return {
      pairingUeid: pairing.ueid,
      pairingCode: code,
      expiresAt: expiresAt.toISOString(),
      ttlMinutes: PAIRING_TTL_MINUTES,
    };
  }

  async claimPairing(input: ClaimPairingDto) {
    const codeHash = this.hashPairingCode(input.code);
    const pairing = await this.prisma.devicePairing.findUnique({
      where: { codeHash },
    });

    if (!pairing) {
      throw new UnauthorizedException('The pairing code is invalid or expired.');
    }

    if (pairing.consumedAt || pairing.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('The pairing code is invalid or expired.');
    }

    await this.prisma.devicePairing.update({
      where: { id: pairing.id },
      data: { attemptCount: { increment: 1 } },
    });

    const device = await this.register(pairing.userUeid, {
      client: input.client,
      deviceId: input.deviceId,
      displayName: input.displayName,
    });

    const session = await this.authService.createSession(
      pairing.userUeid,
      input.client,
      device.ueid,
    );

    await this.prisma.devicePairing.update({
      where: { id: pairing.id },
      data: {
        consumedAt: new Date(),
        client: input.client,
        deviceId: input.deviceId,
        displayName: input.displayName,
      },
    });

    await this.auditService.record({
      action: 'DEVICE_PAIRED',
      entityUeid: device.ueid,
      description: 'Companion device paired and a device-bound session issued.',
      metadata: {
        client: input.client,
        userUeid: pairing.userUeid,
        pairingUeid: pairing.ueid,
      },
    });

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: session.user,
      device: {
        ueid: device.ueid,
        client: device.client,
        deviceId: device.deviceId,
        displayName: device.displayName,
      },
    };
  }

  async listDevices(userUeid: string) {
    return this.prisma.jarvisDevice.findMany({
      where: {
        user: { ueid: userUeid },
        status: { not: 'SOFT_DELETED' },
      },
      orderBy: { lastSeenAt: 'desc' },
      select: {
        ueid: true,
        client: true,
        deviceId: true,
        displayName: true,
        status: true,
        lastSeenAt: true,
        createdAt: true,
      },
    });
  }

  async revokeDevice(userUeid: string, deviceUeid: string) {
    const device = await this.prisma.jarvisDevice.findFirst({
      where: {
        ueid: deviceUeid,
        user: { ueid: userUeid },
      },
    });

    if (!device) {
      throw new NotFoundException('Device not found.');
    }

    const revokedSessions = await this.authService.revokeDeviceSessions(
      device.ueid,
    );

    await this.prisma.jarvisDevice.update({
      where: { id: device.id },
      data: { status: 'SOFT_DELETED' },
    });

    await this.auditService.record({
      action: 'DEVICE_REVOKED',
      entityUeid: device.ueid,
      description: 'Device revoked and its sessions invalidated.',
      metadata: { revokedSessions },
    });
    await this.eventBus.publish('jarvis.device.revoked', {
      deviceUeid: device.ueid,
      userUeid,
    });

    return {
      deviceUeid: device.ueid,
      status: 'SOFT_DELETED',
      revokedSessions,
    };
  }

  private generatePairingCode(): string {
    const bytes = randomBytes(PAIRING_CODE_LENGTH);
    let code = '';

    for (let index = 0; index < PAIRING_CODE_LENGTH; index += 1) {
      code += PAIRING_ALPHABET[bytes[index] % PAIRING_ALPHABET.length];
    }

    return `${code.slice(0, 4)}-${code.slice(4)}`;
  }

  private hashPairingCode(code: string): string {
    const normalized = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return createHash('sha256').update(normalized).digest('hex');
  }
}
