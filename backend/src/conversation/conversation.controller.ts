import { Body, Controller, Get, Param, Post, Version } from '@nestjs/common';

import { ConversationService } from './conversation.service';
import { CreateConversationDto } from './dto/create-conversation.dto';

@Controller('conversations')
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Post()
  @Version('1')
  create(@Body() dto: CreateConversationDto) {
    return this.conversationService.create(dto.title);
  }

  @Get()
  @Version('1')
  findAll() {
    return this.conversationService.findAll();
  }

  @Get(':ueid')
  @Version('1')
  findByUeid(@Param('ueid') ueid: string) {
    return this.conversationService.findByUeid(ueid);
  }
}
