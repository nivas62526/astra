import { Global, Module } from '@nestjs/common';
import { HttpLoggingInterceptor } from './http-logging.interceptor';
import { MetricsService } from './metrics.service';
import { ObservabilityController } from './observability.controller';

@Global()
@Module({
  controllers: [ObservabilityController],
  providers: [MetricsService, HttpLoggingInterceptor],
  exports: [MetricsService, HttpLoggingInterceptor],
})
export class ObservabilityModule {}
