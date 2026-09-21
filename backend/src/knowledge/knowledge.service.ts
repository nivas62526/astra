import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

import { PrismaService } from '../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventBusService } from '../events/event-bus.service';

@Injectable()
export class KnowledgeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
  ) {}

  getStatus() {
    return {
      success: true,
      service: 'ASTRA Knowledge Engine',
      status: 'ready',
    };
  }

  async createSource(data: {
    name: string;
    type: 'FILE' | 'WEB' | 'RESEARCH' | 'MARKET' | 'USER' | 'SYSTEM';
    uri?: string;
    description?: string;
    metadata?: Prisma.InputJsonValue;
  }) {
    const source = await this.prisma.knowledgeSource.create({
      data: {
        ueid: `KS-${crypto.randomUUID()}`,
        name: data.name,
        type: data.type,
        uri: data.uri,
        description: data.description,
        metadata: data.metadata,
      },
    });

    await this.auditService.record({
      action: 'KNOWLEDGE_SOURCE_CREATED',
      entityUeid: source.ueid,
      description: 'Knowledge source created.',
      metadata: { type: source.type },
    });
    await this.eventBus.publish('knowledge.source.created', {
      sourceUeid: source.ueid,
    });

    return source;
  }

  async getSources() {
    return this.prisma.knowledgeSource.findMany({
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async createDocument(
    sourceUeid: string,
    data: {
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
    const source = await this.prisma.knowledgeSource.findFirst({
      where: {
        ueid: sourceUeid,
      },
    });

    if (!source) {
      throw new NotFoundException(`Knowledge source '${sourceUeid}' not found`);
    }

    const document = await this.prisma.knowledgeDocument.create({
      data: {
        ueid: `KD-${crypto.randomUUID()}`,
        title: data.title,
        fileName: data.fileName,
        mimeType: data.mimeType,
        fileSize: data.fileSize,
        checksum: data.checksum,
        language: data.language,
        description: data.description,
        metadata: data.metadata,
        source: {
          connect: {
            id: source.id,
          },
        },
      },
    });

    await this.auditService.record({
      action: 'KNOWLEDGE_DOCUMENT_CREATED',
      entityUeid: document.ueid,
      description: 'Knowledge document record created.',
      metadata: { sourceUeid },
    });
    await this.eventBus.publish('knowledge.document.created', {
      documentUeid: document.ueid,
      sourceUeid,
    });

    return document;
  }

  async getDocuments(sourceUeid: string) {
    const source = await this.prisma.knowledgeSource.findFirst({
      where: {
        ueid: sourceUeid,
      },
    });

    if (!source) {
      throw new NotFoundException(`Knowledge source '${sourceUeid}' not found`);
    }

    return this.prisma.knowledgeDocument.findMany({
      where: {
        sourceId: source.id,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}
