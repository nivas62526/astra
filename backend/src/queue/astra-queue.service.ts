import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { JobsOptions, Queue } from 'bullmq';
import { FOUNDATION_QUEUE } from './queue.constants';

@Injectable()
export class AstraQueueService {
  constructor(@InjectQueue(FOUNDATION_QUEUE) private readonly queue: Queue) {}

  async enqueue<TData extends Record<string, unknown>>(
    name: string,
    data: TData,
    options: JobsOptions = {},
  ): Promise<{ id: string | undefined; name: string }> {
    const job = await this.queue.add(name, data, {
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
}
