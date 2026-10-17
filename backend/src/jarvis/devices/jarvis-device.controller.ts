import { Body, Controller, Post, Req, Version } from '@nestjs/common';

import type { IdentityRequest } from '../../identity/identity.guard';
import { RequirePermission } from '../../identity/require-permission.decorator';
import { RegisterJarvisDeviceDto } from './dto/register-jarvis-device.dto';
import { JarvisDeviceService } from './jarvis-device.service';

@Controller('jarvis/devices')
export class JarvisDeviceController {
  constructor(private readonly deviceService: JarvisDeviceService) {}

  @Post('register')
  @Version('1')
  @RequirePermission('jarvis', 'WRITE')
  register(
    @Req() request: IdentityRequest,
    @Body() dto: RegisterJarvisDeviceDto,
  ) {
    return this.deviceService.register(request.astraIdentity!.ueid, dto);
  }
}
