import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { JarvisClient } from '../jarvis/contracts/jarvis-turn.types';
import { IdentityService } from './identity.service';
import { AuthenticatedIdentity } from './identity.types';

const scrypt = promisify(scryptCallback) as (
  password: string | Buffer,
  salt: string | Buffer,
  keyLength: number,
  options?: { N: number; r: number; p: number },
) => Promise<Buffer>;

const SCRYPT_COST = 16_384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELISM = 1;
const SCRYPT_KEY_LENGTH = 64;
const SALT_BYTES = 16;
const SESSION_TOKEN_BYTES = 48;

export interface IssuedSession {
  token: string;
  expiresAt: string;
  user: AuthenticatedIdentity;
}

export interface AuthenticatedSession {
  sessionUeid: string;
  expiresAt: Date;
  user: AuthenticatedIdentity;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identityService: IdentityService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  get allowHeaderIdentity(): boolean {
    return this.configService.get<boolean>(
      'security.auth.allowHeaderIdentity',
      false,
    );
  }

  async login(
    username: string,
    password: string,
    client?: JarvisClient,
  ): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({
      where: { username },
      include: { credential: true },
    });

    if (!user || !user.credential || user.deletedAt || user.status !== 'ACTIVE') {
      // Perform one scrypt verification even for unknown users so the response
      // time does not reveal whether the username exists.
      await this.verifyPassword(password, await this.getDummyHash());
      await this.recordLoginFailure(username);
      throw new UnauthorizedException('Invalid username or password.');
    }

    const valid = await this.verifyPassword(
      password,
      user.credential.passwordHash,
    );

    if (!valid) {
      await this.recordLoginFailure(username);
      throw new UnauthorizedException('Invalid username or password.');
    }

    return this.createSession(user.ueid, client);
  }

  async createSession(
    userUeid: string,
    client?: JarvisClient,
    deviceUeid?: string,
  ): Promise<IssuedSession> {
    const user = await this.identityService.resolveActiveIdentity(userUeid);
    const token = this.generateToken();
    const ttlMinutes = this.configService.get<number>(
      'security.auth.sessionTtlMinutes',
      720,
    );
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

    const session = await this.prisma.authSession.create({
      data: {
        ueid: `SES-${randomBytes(12).toString('hex')}`,
        userUeid,
        tokenHash: this.hashToken(token),
        client,
        deviceUeid,
        expiresAt,
      },
    });

    await this.auditService.record({
      action: 'AUTH_SESSION_CREATED',
      entityUeid: session.ueid,
      actor: userUeid,
      description: 'Authenticated session issued.',
      metadata: {
        client: client ?? null,
        deviceUeid: deviceUeid ?? null,
        expiresAt: expiresAt.toISOString(),
      },
    });

    return {
      token,
      expiresAt: expiresAt.toISOString(),
      user,
    };
  }

  async resolveSession(token: string): Promise<AuthenticatedSession> {
    const tokenHash = this.hashToken(token);
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('The ASTRA session is invalid or expired.');
    }

    const user = await this.identityService.resolveActiveIdentity(
      session.userUeid,
    );

    await this.prisma.authSession.update({
      where: { id: session.id },
      data: { lastUsedAt: new Date() },
    });

    return {
      sessionUeid: session.ueid,
      expiresAt: session.expiresAt,
      user,
    };
  }

  async revokeSession(token: string): Promise<{ revoked: boolean }> {
    const tokenHash = this.hashToken(token);
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash },
    });

    if (!session) {
      return { revoked: false };
    }

    if (!session.revokedAt) {
      await this.prisma.authSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      await this.auditService.record({
        action: 'AUTH_SESSION_REVOKED',
        entityUeid: session.ueid,
        actor: session.userUeid,
        description: 'Authenticated session revoked.',
      });
    }

    return { revoked: true };
  }

  async revokeDeviceSessions(deviceUeid: string): Promise<number> {
    const result = await this.prisma.authSession.updateMany({
      where: {
        deviceUeid,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    return result.count;
  }

  /**
   * Development provisioning only. The CLI is confirmation-gated and reads the
   * password from an environment variable so it never appears in argv or logs.
   */
  async setPassword(username: string, password: string): Promise<string> {
    if (password.length < 12) {
      throw new Error('Provisioned passwords must be at least 12 characters.');
    }

    const user = await this.prisma.user.findUnique({ where: { username } });
    if (!user) {
      throw new Error(`No ASTRA user exists with username '${username}'.`);
    }

    const passwordHash = await this.hashPassword(password);

    await this.prisma.userCredential.upsert({
      where: { userUeid: user.ueid },
      create: {
        ueid: `CRED-${randomBytes(12).toString('hex')}`,
        userUeid: user.ueid,
        passwordHash,
      },
      update: {
        passwordHash,
        algorithm: 'scrypt',
      },
    });

    await this.auditService.record({
      action: 'AUTH_CREDENTIAL_PROVISIONED',
      entityUeid: user.ueid,
      actor: user.ueid,
      description: 'Local development credential provisioned.',
    });

    return user.ueid;
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const derived = (await scrypt(
      password,
      salt,
      SCRYPT_KEY_LENGTH,
      { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLELISM },
    )) as Buffer;

    return [
      'scrypt',
      SCRYPT_COST,
      SCRYPT_BLOCK_SIZE,
      SCRYPT_PARALLELISM,
      salt.toString('hex'),
      derived.toString('hex'),
    ].join('$');
  }

  private async verifyPassword(
    password: string,
    storedHash: string,
  ): Promise<boolean> {
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      return false;
    }

    const [, n, r, p, saltHex, expectedHex] = parts;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(expectedHex, 'hex');

    if (salt.length === 0 || expected.length === 0) {
      return false;
    }

    const actual = (await scrypt(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    })) as Buffer;

    return (
      actual.length === expected.length &&
      timingSafeEqual(actual, expected)
    );
  }

  private async getDummyHash(): Promise<string> {
    // A per-process random hash for constant-work unknown-user verification.
    const salt = randomBytes(SALT_BYTES);
    const derived = (await scrypt(
      randomBytes(32).toString('hex'),
      salt,
      SCRYPT_KEY_LENGTH,
      { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLELISM },
    )) as Buffer;

    return [
      'scrypt',
      SCRYPT_COST,
      SCRYPT_BLOCK_SIZE,
      SCRYPT_PARALLELISM,
      salt.toString('hex'),
      derived.toString('hex'),
    ].join('$');
  }

  private generateToken(): string {
    return `ast_${randomBytes(SESSION_TOKEN_BYTES).toString('base64url')}`;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async recordLoginFailure(username: string): Promise<void> {
    await this.auditService.record({
      action: 'AUTH_LOGIN_FAILED',
      actor: 'ANONYMOUS',
      description: 'Failed authentication attempt.',
      metadata: { username },
    });
  }
}
