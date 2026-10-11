import { Body, Controller, Get, Param, Post } from '@nestjs/common';

import { KnowledgeService } from './knowledge.service';
import { CreateKnowledgeDocumentDto } from './dto/create-knowledge-document.dto';
import { CreateKnowledgeSourceDto } from './dto/create-knowledge-source.dto';

@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Get('status')
  getStatus() {
    return this.knowledgeService.getStatus();
  }

  @Post('sources')
  createSource(@Body() body: CreateKnowledgeSourceDto) {
    return this.knowledgeService.createSource(body);
  }

  @Get('sources')
  getSources() {
    return this.knowledgeService.getSources();
  }

  @Post('sources/:ueid/documents')
  createDocument(
    @Param('ueid') sourceUeid: string,
    @Body() body: CreateKnowledgeDocumentDto,
  ) {
    return this.knowledgeService.createDocument(sourceUeid, body);
  }

  @Get('sources/:ueid/documents')
  getDocuments(@Param('ueid') sourceUeid: string) {
    return this.knowledgeService.getDocuments(sourceUeid);
  }
}
