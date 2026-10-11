import { Global, Module } from '@nestjs/common';
import { AstraQueueService } from './astra-queue.service';
import { FoundationProcessor } from './foundation.processor';

@Global()
@Module({
  providers: [AstraQueueService, FoundationProcessor],
  exports: [AstraQueueService],
})
export class QueueModule {}
