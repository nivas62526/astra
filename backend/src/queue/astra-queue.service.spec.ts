import { ServiceUnavailableException } from '@nestjs/common';
import { AstraQueueService } from './astra-queue.service';

describe('AstraQueueService', () => {
  const redis = {
    isHealthy: jest.fn(),
  };

  const configService = {
    getOrThrow: jest.fn(),
  };

  const logger = {
    warn: jest.fn(),
    error: jest.fn(),
  };

  let service: AstraQueueService;

  beforeEach(() => {
    jest.clearAllMocks();

    service = new AstraQueueService(
      redis as any,
      configService as any,
      logger as any,
    );
  });

  it('enqueues a job successfully', async () => {
    const add = jest.fn().mockResolvedValue({
      id: 'job-001',
      name: 'foundation.maintenance',
    });

    (service as any).queue = {
      add,
    };

    const result = await service.enqueue(
      'foundation.maintenance',
      { source: 'test' },
    );

    expect(result).toEqual({
      id: 'job-001',
      name: 'foundation.maintenance',
    });

    expect(add).toHaveBeenCalledWith(
      'foundation.maintenance',
      { source: 'test' },
      expect.objectContaining({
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
      }),
    );
  });

  it('throws when the main queue is unavailable', async () => {
    await expect(
      service.enqueue('foundation.maintenance', { source: 'test' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('enqueues a dead-letter job successfully', async () => {
    const add = jest.fn().mockResolvedValue(undefined);

    (service as any).deadLetterQueue = {
      add,
    };

    const data = {
      originalJobId: 'job-001',
      originalName: 'foundation.maintenance',
      reason: 'test failure',
    };

    await service.enqueueDeadLetter(data);

    expect(add).toHaveBeenCalledWith(
      'failed-job',
      data,
      {
        removeOnComplete: false,
        removeOnFail: false,
      },
    );
  });

  it('logs a warning when dead-letter queue is unavailable', async () => {
    await service.enqueueDeadLetter({
      originalJobId: 'job-001',
    });

    expect(logger.warn).toHaveBeenCalledWith(
      'Unable to persist a failed job because Redis is unavailable.',
      'AstraQueueService',
    );
  });
});
