import { Controller, Get, Version } from '@nestjs/common';
import { MetricsService } from './metrics.service';

@Controller('system')
export class ObservabilityController {
  constructor(private readonly metrics: MetricsService) {}

  @Get('metrics')
  @Version('1')
  metricsSnapshot() {
    return this.metrics.snapshot();
  }
}
