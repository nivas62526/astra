import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsOptions, Queue } from 'bullmq';
import Redis from 'ioredis';
import { AstraLoggerService } from '../common/logging/astra-logger.service';
import { RedisService } from '../common/redis/redis.service';
import { DEAD_LETTER_QUEUE, FOUNDATION_QUEUE } from './queue.constants';

@Injectable()
export class AstraQueueService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private connection?: Redis;
  private queue?: Queue;
  private deadLetterQueue?: Queue;

  constructor(
    private readonly redis: RedisService,
    private readonly configService: ConfigService,
    private readonly logger: AstraLoggerService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!(await this.redis.isHealthy())) {
      this.logger.warn(
        'Redis is unavailable; queue workers are not started.',
        'AstraQueueService',
      );
      return;
    }

    const connection = new Redis(
      this.configService.getOrThrow<string>('redis.url'),
      {
        connectTimeout: this.configService.getOrThrow<number>(
          'redis.connectTimeoutMs',
        ),
        enableOfflineQueue: false,
        lazyConnect: true,
        maxRetriesPerRequest: null,
        retryStrategy: () => null,
      },
    );

    connection.on('error', (error: Error) => {
      this.logger.error(
        'Queue Redis connection error.',
        error.stack,
        'AstraQueueService',
      );
    });

    try {
      await connection.connect();
      await connection.ping();
      this.connection = connection;
      this.queue = new Queue(FOUNDATION_QUEUE, { connection });
      this.deadLetterQueue = new Queue(DEAD_LETTER_QUEUE, { connection });
    } catch (error) {
      this.logger.warn(
        `Queue workers are not started. ${this.errorMessage(error)}`,
        'AstraQueueService',
      );
      connection.disconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
    await this.deadLetterQueue?.close();

    if (this.connection && this.connection.status !== 'end') {
      await this.connection.quit();
    }
  }

  isReady(): boolean {
    return Boolean(this.connection && this.queue && this.deadLetterQueue);
  }

  createWorkerConnection(): Redis | undefined {
    if (!this.connection) {
      return undefined;
    }

    return this.connection.duplicate({
      enableOfflineQueue: false,
      maxRetriesPerRequest: null,
      retryStrategy: () => null,
    });
  }

  async enqueue<TData extends Record<string, unknown>>(
    name: string,
    data: TData,
    options: JobsOptions = {},
  ): Promise<{ id: string | undefined; name: string }> {
    const queue = this.requireQueue();
    const job = await queue.add(name, data, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 1000,
      },
      removeOnComplete: {
        age: 86400,
        count: 1000,
      },
      removeOnFail: false,
      ...options,
    });

    return { id: job.id, name: job.name };
  }

  async enqueueDeadLetter(data: Record<string, unknown>): Promise<void> {
    const deadLetterQueue = this.deadLetterQueue;

    if (!deadLetterQueue) {
      this.logger.warn(
        'Unable to persist a failed job because Redis is unavailable.',
        'AstraQueueService',
      );
      return;
    }

    await deadLetterQueue.add('failed-job', data, {
      removeOnComplete: false,
      removeOnFail: false,
    });
  }

  private requireQueue(): Queue {
    if (!this.queue) {
      throw new ServiceUnavailableException(
        'The ASTRA queue is unavailable because Redis is not ready.',
      );
    }

    return this.queue;
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown error.';
  }
}
