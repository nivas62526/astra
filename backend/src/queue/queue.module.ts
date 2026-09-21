import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { AstraQueueService } from './astra-queue.service';
import { FoundationProcessor } from './foundation.processor';
import { DEAD_LETTER_QUEUE, FOUNDATION_QUEUE } from './queue.constants';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          url: configService.getOrThrow<string>('redis.url'),
          maxRetriesPerRequest: null,
        },
      }),
    }),
    BullModule.registerQueue(
      { name: FOUNDATION_QUEUE },
      { name: DEAD_LETTER_QUEUE },
    ),
  ],
  providers: [AstraQueueService, FoundationProcessor],
  exports: [AstraQueueService],
})
export class QueueModule {}
