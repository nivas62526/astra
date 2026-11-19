import { Body, Controller, Get, Param, Post, Version } from '@nestjs/common';

import { RequirePermission } from '../identity/require-permission.decorator';
import { RequestActor } from '../identity/decorators/request-actor.decorator';
import { ConversationService } from './conversation.service';
import { CreateConversationDto } from './dto/create-conversation.dto';

@Controller('conversations')
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Post()
  @Version('1')
  @RequirePermission('conversation', 'WRITE')
  create(
    @RequestActor() actorUeid: string,
    @Body() dto: CreateConversationDto,
  ) {
    return this.conversationService.create(actorUeid, dto.title);
  }

  @Get()
  @Version('1')
  @RequirePermission('conversation', 'READ')
  findAll(@RequestActor() actorUeid: string) {
    return this.conversationService.findAll(actorUeid);
  }

  @Get(':ueid')
  @Version('1')
  @RequirePermission('conversation', 'READ')
  findByUeid(
    @RequestActor() actorUeid: string,
    @Param('ueid') ueid: string,
  ) {
    return this.conversationService.findByUeid(actorUeid, ueid);
  }
}
