import { Injectable } from '@nestjs/common';
import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { AstraLoggerService } from '../common/logging/astra-logger.service';
import {
  DEAD_LETTER_QUEUE,
  FOUNDATION_JOB,
  FOUNDATION_QUEUE,
} from './queue.constants';

@Processor(FOUNDATION_QUEUE, { concurrency: 5 })
@Injectable()
export class FoundationProcessor extends WorkerHost {
  constructor(
    @InjectQueue(DEAD_LETTER_QUEUE)
    private readonly deadLetterQueue: Queue,
    private readonly logger: AstraLoggerService,
  ) {
    super();
  }

  async process(job: Job): Promise<Record<string, unknown>> {
    switch (job.name) {
      case FOUNDATION_JOB.MAINTENANCE:
        this.logger.debug(
          'Completed scheduled foundation maintenance.',
          'Queue',
        );
        return { completedAt: new Date().toISOString() };
      default:
        throw new Error(`No processor is registered for job '${job.name}'.`);
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job | undefined, error: Error): Promise<void> {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) {
      return;
    }

    await this.deadLetterQueue.add(
      'failed-job',
      {
        originalJobId: job.id,
        originalName: job.name,
        originalData: job.data,
        failedAt: new Date().toISOString(),
        reason: error.message,
      },
      { removeOnComplete: false, removeOnFail: false },
    );
  }
}
