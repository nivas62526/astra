import { Controller, Get, Version } from '@nestjs/common';
import { Public } from '../identity/public.decorator';
import { MetricsService } from './metrics.service';

/**
 * Read-only operational metrics. Intentionally public so local process and
 * infrastructure probes can scrape it without a user identity. It exposes no
 * credentials, request bodies, or user data.
 */
@Public()
@Controller('system')
export class ObservabilityController {
  constructor(private readonly metrics: MetricsService) {}

  @Get('metrics')
  @Version('1')
  metricsSnapshot() {
    return this.metrics.snapshot();
  }
}
