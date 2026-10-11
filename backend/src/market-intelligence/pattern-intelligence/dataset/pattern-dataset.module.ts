import { Module } from '@nestjs/common';
import { PatternDatasetGenerator } from './pattern-dataset.generator';

@Module({
  providers: [PatternDatasetGenerator],
  exports: [PatternDatasetGenerator],
})
export class PatternDatasetModule {}
