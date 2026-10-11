import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { AstraLoggerService } from '../logging/astra-logger.service';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly client: Redis;
  private readonly retryCooldownMs: number;
  private nextConnectionAttemptAt = 0;

  constructor(
    configService: ConfigService,
    private readonly logger: AstraLoggerService,
  ) {
    this.retryCooldownMs = configService.getOrThrow<number>(
      'redis.retryCooldownMs',
    );
    this.client = new Redis(configService.getOrThrow<string>('redis.url'), {
      keyPrefix: configService.getOrThrow<string>('redis.keyPrefix'),
      connectTimeout: configService.getOrThrow<number>(
        'redis.connectTimeoutMs',
      ),
      enableOfflineQueue: false,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });

    this.client.on('error', (error: Error) => {
      this.logger.error('Redis connection error.', error.stack, 'RedisService');
    });
  }

  async onModuleInit(): Promise<void> {
    if (!(await this.isHealthy())) {
      this.logger.warn(
        'Redis is unavailable; cache and queue features are not ready.',
        'RedisService',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end') {
      await this.client.quit();
    }
  }

  getClient(): Redis {
    return this.client;
  }

  async set(
    key: string,
    value: string,
    ttlSeconds?: number,
  ): Promise<'OK' | null> {
    return this.execute(() => {
      if (ttlSeconds) {
        return this.client.set(key, value, 'EX', ttlSeconds);
      }

      return this.client.set(key, value);
    });
  }

  async get(key: string): Promise<string | null> {
    return this.execute(() => this.client.get(key));
  }

  async del(key: string): Promise<number> {
    return this.execute(() => this.client.del(key));
  }

  async isHealthy(): Promise<boolean> {
    if (Date.now() < this.nextConnectionAttemptAt) {
      return false;
    }

    try {
      await this.ensureConnected();
      return (await this.client.ping()) === 'PONG';
    } catch {
      this.nextConnectionAttemptAt = Date.now() + this.retryCooldownMs;
      return false;
    }
  }

  private async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (!(await this.isHealthy())) {
      throw new ServiceUnavailableException('Redis is unavailable.');
    }

    return operation();
  }

  private async ensureConnected(): Promise<void> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      await this.client.connect();
    }
  }
}
