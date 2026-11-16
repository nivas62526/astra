import { Body, Controller, Post, Version } from '@nestjs/common';

import { RequirePermission } from '../../identity/require-permission.decorator';
import { PreviewJarvisActionDto } from './dto/preview-jarvis-action.dto';
import { JarvisActionService } from './jarvis-action.service';

@Controller('jarvis/actions')
export class JarvisActionController {
  constructor(private readonly actionService: JarvisActionService) {}

  @Post('preview')
  @Version('1')
  @RequirePermission('jarvis', 'WRITE')
  preview(@Body() dto: PreviewJarvisActionDto) {
    return this.actionService.preview(dto);
  }
}
