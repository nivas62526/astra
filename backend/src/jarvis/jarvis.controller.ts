import { Body, Controller, Post, Version } from '@nestjs/common';

import { SubmitJarvisTurnDto } from './dto/submit-jarvis-turn.dto';
import { RequirePermission } from '../identity/require-permission.decorator';
import { JarvisService } from './jarvis.service';

@Controller('jarvis')
export class JarvisController {
  constructor(private readonly jarvisService: JarvisService) {}

  @Post('turns')
  @Version('1')
  @RequirePermission('jarvis', 'WRITE')
  submitTurn(@Body() dto: SubmitJarvisTurnDto) {
    return this.jarvisService.submitTurn(dto);
  }
}
