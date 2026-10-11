import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AstraLoggerService } from '../../../common/logging/astra-logger.service';
import { HistoricalPatternMemoryService } from './historical-pattern-memory.service';

/** Repairs Qdrant index state from the durable PostgreSQL source of truth. */
@Injectable()
export class PatternMemoryRecoveryScheduler implements OnApplicationBootstrap {
  constructor(
    private readonly memory: HistoricalPatternMemoryService,
    private readonly logger: AstraLoggerService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.recover();
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async recover(): Promise<void> {
    try {
      const result = await this.memory.recoverVectorIndexes(100);

      if (result.examined > 0) {
        this.logger.log(
          {
            event: 'market.pattern-memory.recovery.completed',
            ...result,
          },
          'PatternMemoryRecovery',
        );
      }
    } catch (error) {
      this.logger.error(
        'Pattern-memory vector-index recovery failed.',
        error instanceof Error ? error.stack : String(error),
        'PatternMemoryRecovery',
      );
    }
  }
}
