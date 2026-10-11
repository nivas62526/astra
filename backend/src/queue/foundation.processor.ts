import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import Redis from 'ioredis';
import { AstraLoggerService } from '../common/logging/astra-logger.service';
import { AstraQueueService } from './astra-queue.service';
import { FOUNDATION_JOB, FOUNDATION_QUEUE } from './queue.constants';

@Injectable()
export class FoundationProcessor
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly queue: AstraQueueService,
    private readonly logger: AstraLoggerService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const connection = this.queue.createWorkerConnection();

    if (!connection) {
      return;
    }

    connection.on('error', (error: Error) => {
      this.logger.error(
        'Queue worker Redis connection error.',
        error.stack,
        'FoundationProcessor',
      );
    });

    try {
      await connection.connect();
      this.connection = connection;
      this.worker = new Worker(FOUNDATION_QUEUE, (job) => this.process(job), {
        connection,
        concurrency: 5,
      });
      this.worker.on('failed', (job, error) => {
        void this.handleFailedJob(job, error);
      });
    } catch (error) {
      this.logger.warn(
        `Queue worker is not started. ${this.errorMessage(error)}`,
        'FoundationProcessor',
      );
      connection.disconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();

    if (this.connection && this.connection.status !== 'end') {
      await this.connection.quit();
    }
  }

  private process(job: Job): Promise<Record<string, unknown>> {
    switch (job.name) {
      case FOUNDATION_JOB.MAINTENANCE:
        this.logger.debug(
          'Completed scheduled foundation maintenance.',
          'Queue',
        );
        return Promise.resolve({ completedAt: new Date().toISOString() });
      default:
        throw new Error(`No processor is registered for job '${job.name}'.`);
    }
  }

  private async handleFailedJob(
    job: Job | undefined,
    error: Error,
  ): Promise<void> {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) {
      return;
    }

    try {
      await this.queue.enqueueDeadLetter({
        originalJobId: job.id,
        originalName: job.name,
        originalData: job.data,
        failedAt: new Date().toISOString(),
        reason: error.message,
      });
    } catch (deadLetterError) {
      this.logger.error(
        'Failed to persist a dead-letter job.',
        this.errorMessage(deadLetterError),
        'FoundationProcessor',
      );
    }
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown error.';
  }
}
