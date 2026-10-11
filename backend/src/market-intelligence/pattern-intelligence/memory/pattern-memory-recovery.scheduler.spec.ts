jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_5_MINUTES: '*/5 * * * *' },
}));
jest.mock('../../../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { PatternMemoryRecoveryScheduler } from './pattern-memory-recovery.scheduler';

describe('PatternMemoryRecoveryScheduler', () => {
  let memory: any;
  let logger: any;
  let scheduler: PatternMemoryRecoveryScheduler;

  beforeEach(() => {
    memory = { recoverVectorIndexes: jest.fn() };
    logger = { log: jest.fn(), error: jest.fn() };
    scheduler = new PatternMemoryRecoveryScheduler(memory, logger);
  });

  it('recovers pending/failed indexes on application startup', async () => {
    memory.recoverVectorIndexes.mockResolvedValue({
      examined: 2,
      indexed: 1,
      failed: 1,
      skipped: 0,
    });

    await scheduler.onApplicationBootstrap();

    expect(memory.recoverVectorIndexes).toHaveBeenCalledWith(100);
    expect(logger.log).toHaveBeenCalledWith(
      expect.objectContaining({ examined: 2 }),
      'PatternMemoryRecovery',
    );
  });

  it('does not make noise if there is nothing to recover', async () => {
    memory.recoverVectorIndexes.mockResolvedValue({
      examined: 0,
      indexed: 0,
      failed: 0,
      skipped: 0,
    });

    await scheduler.recover();

    expect(logger.log).not.toHaveBeenCalled();
  });

  it('contains recovery failures so background scheduling cannot crash ASTRA', async () => {
    memory.recoverVectorIndexes.mockRejectedValue(new Error('offline'));

    await expect(scheduler.recover()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      'Pattern-memory vector-index recovery failed.',
      expect.stringContaining('offline'),
      'PatternMemoryRecovery',
    );
  });
});
