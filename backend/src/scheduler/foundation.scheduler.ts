import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AstraQueueService } from '../queue/astra-queue.service';
import { FOUNDATION_JOB } from '../queue/queue.constants';
import { AstraLoggerService } from '../common/logging/astra-logger.service';

@Injectable()
export class FoundationScheduler {
  constructor(
    private readonly queue: AstraQueueService,
    private readonly logger: AstraLoggerService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async scheduleMaintenance(): Promise<void> {
    try {
      await this.queue.enqueue(FOUNDATION_JOB.MAINTENANCE, {
        scheduledAt: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.warn(
        `Scheduled maintenance was skipped. ${error instanceof Error ? error.message : 'Unknown error.'}`,
        'FoundationScheduler',
      );
    }
  }
}
