import { Module } from '@nestjs/common';
import { HistoricalPatternMemoryService } from './historical-pattern-memory.service';
import { PatternMemoryRecoveryScheduler } from './pattern-memory-recovery.scheduler';
import { PatternMemoryRepository } from './pattern-memory.repository';

@Module({
  providers: [
    PatternMemoryRepository,
    HistoricalPatternMemoryService,
    PatternMemoryRecoveryScheduler,
  ],
  exports: [PatternMemoryRepository, HistoricalPatternMemoryService],
})
export class PatternMemoryModule {}
