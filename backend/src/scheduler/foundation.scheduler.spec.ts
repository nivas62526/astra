jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: {
    EVERY_HOUR: '0 * * * *',
  },
}));

import { FoundationScheduler } from './foundation.scheduler';
import { FOUNDATION_JOB } from '../queue/queue.constants';

describe('FoundationScheduler', () => {
  let scheduler: FoundationScheduler;
  let queue: any;
  let logger: any;

  beforeEach(() => {
    queue = {
      enqueue: jest.fn(),
    };

    logger = {
      warn: jest.fn(),
    };

    scheduler = new FoundationScheduler(queue, logger);
  });

  it('should enqueue foundation maintenance', async () => {
    queue.enqueue.mockResolvedValue({
      id: 'job-1',
      name: FOUNDATION_JOB.MAINTENANCE,
    });

    await scheduler.scheduleMaintenance();

    expect(queue.enqueue).toHaveBeenCalledWith(
      FOUNDATION_JOB.MAINTENANCE,
      expect.objectContaining({
        scheduledAt: expect.any(String),
      }),
    );
  });

  it('should not throw when queue is unavailable', async () => {
    queue.enqueue.mockRejectedValue(
      new Error('Queue unavailable'),
    );

    await expect(
      scheduler.scheduleMaintenance(),
    ).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith(
      'Scheduled maintenance was skipped. Queue unavailable',
      'FoundationScheduler',
    );
  });
});