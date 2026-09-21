import { Body, Controller, Get, Param, Post, Version } from '@nestjs/common';

import { MessageService } from './message.service';
import { CreateMessageDto } from './dto/create-message.dto';

@Controller('conversations/:ueid/messages')
export class MessageController {
  constructor(private readonly messageService: MessageService) {}

  @Post()
  @Version('1')
  create(@Param('ueid') ueid: string, @Body() dto: CreateMessageDto) {
    return this.messageService.create(ueid, dto.role, dto.content);
  }

  @Get()
  @Version('1')
  findAll(@Param('ueid') ueid: string) {
    return this.messageService.findAll(ueid);
  }
}
