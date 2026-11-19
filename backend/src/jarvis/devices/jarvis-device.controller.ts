import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Version,
} from '@nestjs/common';

import type { IdentityRequest } from '../../identity/identity.guard';
import { Public } from '../../identity/public.decorator';
import { RequirePermission } from '../../identity/require-permission.decorator';
import {
  ClaimPairingDto,
  CreatePairingDto,
} from './dto/pair-device.dto';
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

  @Post('pairing')
  @Version('1')
  @RequirePermission('jarvis', 'WRITE')
  createPairing(
    @Req() request: IdentityRequest,
    @Body() dto: CreatePairingDto,
  ) {
    return this.deviceService.createPairing(
      request.astraIdentity!.ueid,
      dto,
    );
  }

  @Public()
  @Post('pairing/claim')
  @Version('1')
  claimPairing(@Body() dto: ClaimPairingDto) {
    return this.deviceService.claimPairing(dto);
  }

  @Get()
  @Version('1')
  @RequirePermission('jarvis', 'WRITE')
  listDevices(@Req() request: IdentityRequest) {
    return this.deviceService.listDevices(request.astraIdentity!.ueid);
  }

  @Delete(':ueid')
  @Version('1')
  @RequirePermission('jarvis', 'WRITE')
  revokeDevice(
    @Req() request: IdentityRequest,
    @Param('ueid') deviceUeid: string,
  ) {
    return this.deviceService.revokeDevice(
      request.astraIdentity!.ueid,
      deviceUeid,
    );
  }
}
