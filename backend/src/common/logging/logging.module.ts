import { Global, Module } from '@nestjs/common';
import { AstraLoggerService } from './astra-logger.service';

@Global()
@Module({
  providers: [AstraLoggerService],
  exports: [AstraLoggerService],
})
export class LoggingModule {}
