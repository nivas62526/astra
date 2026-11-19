import { Body, Controller, Get, Param, Post, Version } from '@nestjs/common';

import { RequirePermission } from '../identity/require-permission.decorator';
import { RequestActor } from '../identity/decorators/request-actor.decorator';
import { MessageService } from './message.service';
import { CreateMessageDto } from './dto/create-message.dto';

@Controller('conversations/:ueid/messages')
export class MessageController {
  constructor(private readonly messageService: MessageService) {}

  @Post()
  @Version('1')
  @RequirePermission('conversation', 'WRITE')
  create(
    @RequestActor() actorUeid: string,
    @Param('ueid') ueid: string,
    @Body() dto: CreateMessageDto,
  ) {
    return this.messageService.create(
      actorUeid,
      ueid,
      dto.role,
      dto.content,
    );
  }

  @Get()
  @Version('1')
  @RequirePermission('conversation', 'READ')
  findAll(
    @RequestActor() actorUeid: string,
    @Param('ueid') ueid: string,
  ) {
    return this.messageService.findAll(actorUeid, ueid);
  }
}
