import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AstraQueueService } from '../queue/astra-queue.service';
import { FOUNDATION_JOB } from '../queue/queue.constants';

@Injectable()
export class FoundationScheduler {
  constructor(private readonly queue: AstraQueueService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async scheduleMaintenance(): Promise<void> {
    await this.queue.enqueue(FOUNDATION_JOB.MAINTENANCE, {
      scheduledAt: new Date().toISOString(),
    });
  }
}
