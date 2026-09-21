import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

import { KnowledgeService } from './knowledge.service';

@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Get('status')
  getStatus() {
    return this.knowledgeService.getStatus();
  }

  @Post('sources')
  createSource(
    @Body()
    body: {
      name: string;
      type: 'FILE' | 'WEB' | 'RESEARCH' | 'MARKET' | 'USER' | 'SYSTEM';
      uri?: string;
      description?: string;
      metadata?: Prisma.InputJsonValue;
    },
  ) {
    return this.knowledgeService.createSource(body);
  }

  @Get('sources')
  getSources() {
    return this.knowledgeService.getSources();
  }

  @Post('sources/:ueid/documents')
  createDocument(
    @Param('ueid') sourceUeid: string,
    @Body()
    body: {
      title: string;
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
      checksum?: string;
      language?: string;
      description?: string;
      metadata?: Prisma.InputJsonValue;
    },
  ) {
    return this.knowledgeService.createDocument(sourceUeid, body);
  }

  @Get('sources/:ueid/documents')
  getDocuments(@Param('ueid') sourceUeid: string) {
    return this.knowledgeService.getDocuments(sourceUeid);
  }
}
