import { Controller, Get, Version } from '@nestjs/common';

import { Public } from '../identity/public.decorator';
import { HealthService } from './health.service';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Version('1')
  getReadiness() {
    return this.healthService.getReadiness();
  }

  @Get('live')
  @Version('1')
  getLiveness() {
    return this.healthService.getLiveness();
  }

  @Get('ready')
  @Version('1')
  getReadinessDetails() {
    return this.healthService.getReadiness();
  }
}
