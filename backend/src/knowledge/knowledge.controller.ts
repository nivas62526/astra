import { Body, Controller, Get, Param, Post } from '@nestjs/common';

import { RequestActor } from '../identity/decorators/request-actor.decorator';
import { RequirePermission } from '../identity/require-permission.decorator';
import { KnowledgeService } from './knowledge.service';
import { CreateKnowledgeDocumentDto } from './dto/create-knowledge-document.dto';
import { CreateKnowledgeSourceDto } from './dto/create-knowledge-source.dto';

@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Get('status')
  @RequirePermission('knowledge', 'READ')
  getStatus() {
    return this.knowledgeService.getStatus();
  }

  @Post('sources')
  @RequirePermission('knowledge', 'WRITE')
  createSource(
    @RequestActor() actorUeid: string,
    @Body() body: CreateKnowledgeSourceDto,
  ) {
    return this.knowledgeService.createSource(actorUeid, body);
  }

  @Get('sources')
  @RequirePermission('knowledge', 'READ')
  getSources(@RequestActor() actorUeid: string) {
    return this.knowledgeService.getSources(actorUeid);
  }

  @Post('sources/:ueid/documents')
  @RequirePermission('knowledge', 'WRITE')
  createDocument(
    @RequestActor() actorUeid: string,
    @Param('ueid') sourceUeid: string,
    @Body() body: CreateKnowledgeDocumentDto,
  ) {
    return this.knowledgeService.createDocument(actorUeid, sourceUeid, body);
  }

  @Get('sources/:ueid/documents')
  @RequirePermission('knowledge', 'READ')
  getDocuments(
    @RequestActor() actorUeid: string,
    @Param('ueid') sourceUeid: string,
  ) {
    return this.knowledgeService.getDocuments(actorUeid, sourceUeid);
  }
}
