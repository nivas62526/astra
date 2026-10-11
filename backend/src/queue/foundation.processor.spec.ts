import { FOUNDATION_JOB } from './queue.constants';
import { FoundationProcessor } from './foundation.processor';

describe('FoundationProcessor', () => {
  const queue = {
    createWorkerConnection: jest.fn(),
    enqueueDeadLetter: jest.fn(),
  };

  const logger = {
    debug: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  let processor: FoundationProcessor;

  beforeEach(() => {
    jest.clearAllMocks();

    processor = new FoundationProcessor(
      queue as any,
      logger as any,
    );
  });

  it('processes foundation maintenance jobs successfully', async () => {
    const result = await (processor as any).process({
      name: FOUNDATION_JOB.MAINTENANCE,
      data: {},
    });

    expect(result).toEqual({
      completedAt: expect.any(String),
    });

    expect(logger.debug).toHaveBeenCalledWith(
      'Completed scheduled foundation maintenance.',
      'Queue',
    );
  });

  it('throws for an unknown job', () => {
    expect(() =>
      (processor as any).process({
        name: 'unknown.job',
        data: {},
      }),
    ).toThrow(
      "No processor is registered for job 'unknown.job'.",
    );
  });

  it('sends a failed job to the dead-letter queue after final attempt', async () => {
    queue.enqueueDeadLetter.mockResolvedValue(undefined);

    const job = {
      id: 'job-001',
      name: FOUNDATION_JOB.MAINTENANCE,
      data: {
        source: 'test',
      },
      attemptsMade: 3,
      opts: {
        attempts: 3,
      },
    };

    const error = new Error('maintenance failed');

    await (processor as any).handleFailedJob(job, error);

    expect(queue.enqueueDeadLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        originalJobId: 'job-001',
        originalName: FOUNDATION_JOB.MAINTENANCE,
        originalData: {
          source: 'test',
        },
        reason: 'maintenance failed',
        failedAt: expect.any(String),
      }),
    );
  });

  it('does not send a job to dead-letter before the final attempt', async () => {
    const job = {
      id: 'job-001',
      name: FOUNDATION_JOB.MAINTENANCE,
      data: {},
      attemptsMade: 1,
      opts: {
        attempts: 3,
      },
    };

    await (processor as any).handleFailedJob(
      job,
      new Error('temporary failure'),
    );

    expect(queue.enqueueDeadLetter).not.toHaveBeenCalled();
  });

  it('does not send undefined jobs to dead-letter', async () => {
    await (processor as any).handleFailedJob(
      undefined,
      new Error('failure'),
    );

    expect(queue.enqueueDeadLetter).not.toHaveBeenCalled();
  });

  it('logs when dead-letter persistence itself fails', async () => {
    queue.enqueueDeadLetter.mockRejectedValue(
      new Error('Redis unavailable'),
    );

    const job = {
      id: 'job-001',
      name: FOUNDATION_JOB.MAINTENANCE,
      data: {},
      attemptsMade: 3,
      opts: {
        attempts: 3,
      },
    };

    await (processor as any).handleFailedJob(
      job,
      new Error('original failure'),
    );

    expect(logger.error).toHaveBeenCalledWith(
      'Failed to persist a dead-letter job.',
      'Redis unavailable',
      'FoundationProcessor',
    );
  });
});
