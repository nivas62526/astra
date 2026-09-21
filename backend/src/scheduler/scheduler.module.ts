import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { FoundationScheduler } from './foundation.scheduler';

@Global()
@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [FoundationScheduler],
})
export class SchedulerModule {}
