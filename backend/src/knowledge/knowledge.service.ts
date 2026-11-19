import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../generated/prisma/client';

import { PrismaService } from '../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventBusService } from '../events/event-bus.service';
import { QdrantService } from '../common/qdrant/qdrant.service';
import { KnowledgeChunkingService } from './chunking/knowledge-chunking.service';
import { LocalEmbeddingService } from './embedding/local-embedding.service';

export interface KnowledgeSearchResult {
  chunkUeid: string;
  documentUeid: string;
  documentTitle: string;
  sourceUeid: string;
  sourceName: string;
  chunkIndex: number;
  score: number;
  content: string;
}

@Injectable()
export class KnowledgeService {
  private readonly collectionName: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
    private readonly qdrant: QdrantService,
    private readonly embedding: LocalEmbeddingService,
    private readonly chunking: KnowledgeChunkingService,
    configService: ConfigService,
  ) {
    const prefix = configService.get<string>(
      'qdrant.collectionPrefix',
      'astra_',
    );
    this.collectionName = `${prefix}knowledge_v1`;
  }

  getStatus() {
    return {
      service: 'ASTRA Knowledge Engine',
      status: 'ready',
      retrieval: {
        collection: this.collectionName,
        embeddingProvider: LocalEmbeddingService.provider,
        embeddingModel: LocalEmbeddingService.model,
        dimensions: LocalEmbeddingService.dimension,
      },
    };
  }

  async createSource(
    actorUeid: string,
    data: {
      name: string;
      type: 'FILE' | 'WEB' | 'RESEARCH' | 'MARKET' | 'USER' | 'SYSTEM';
      uri?: string;
      description?: string;
      metadata?: Prisma.InputJsonValue;
    },
  ) {
    const source = await this.prisma.knowledgeSource.create({
      data: {
        ueid: `KS-${crypto.randomUUID()}`,
        name: data.name,
        type: data.type,
        uri: data.uri,
        description: data.description,
        metadata: data.metadata,
        ownerUeid: actorUeid,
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

  async getSources(actorUeid: string) {
    return this.prisma.knowledgeSource.findMany({
      where: {
        ownerUeid: actorUeid,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async createDocument(
    actorUeid: string,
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
    const source = await this.requireOwnedSource(actorUeid, sourceUeid);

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

  async getDocuments(actorUeid: string, sourceUeid: string) {
    const source = await this.requireOwnedSource(actorUeid, sourceUeid);

    return this.prisma.knowledgeDocument.findMany({
      where: {
        sourceId: source.id,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async ingestDocument(
    actorUeid: string,
    documentUeid: string,
    content: string,
    replaceExisting = true,
  ) {
    const document = await this.requireOwnedDocument(
      actorUeid,
      documentUeid,
    );
    const chunks = this.chunking.chunk(content);

    if (chunks.length === 0) {
      throw new NotFoundException(
        'The supplied document text produced no indexable content.',
      );
    }

    await this.prisma.knowledgeDocument.update({
      where: { id: document.id },
      data: { status: 'PROCESSING' },
    });

    if (replaceExisting) {
      await this.deleteExistingChunks(actorUeid, document.ueid);
    }

    const indexed: Array<{
      chunkUeid: string;
      chunkIndex: number;
      vectorId: string;
      characterCount: number;
    }> = [];

    try {
      await this.qdrant.ensureCollection(
        this.collectionName,
        LocalEmbeddingService.dimension,
      );

      for (const chunk of chunks) {
        const record = await this.prisma.knowledgeChunk.create({
          data: {
            ueid: `KC-${crypto.randomUUID()}`,
            documentId: document.id,
            chunkIndex: chunk.index,
            content: chunk.content,
            tokenCount: chunk.tokenCount,
            characterCount: chunk.characterCount,
            status: 'EMBEDDED',
            embeddingProvider: LocalEmbeddingService.provider,
            embeddingModel: LocalEmbeddingService.model,
          },
        });

        const vector = this.embedding.embed(
          `${document.title}\n${chunk.content}`,
        );

        await this.qdrant.upsertPoint(
          this.collectionName,
          record.id,
          vector,
          {
            ownerUeid: actorUeid,
            documentUeid: document.ueid,
            sourceUeid: document.source.ueid,
            chunkUeid: record.ueid,
            chunkIndex: chunk.index,
            title: document.title,
          },
        );

        await this.prisma.knowledgeChunk.update({
          where: { id: record.id },
          data: {
            status: 'INDEXED',
            vectorId: record.id,
          },
        });

        indexed.push({
          chunkUeid: record.ueid,
          chunkIndex: chunk.index,
          vectorId: record.id,
          characterCount: chunk.characterCount,
        });
      }

      await this.prisma.knowledgeDocument.update({
        where: { id: document.id },
        data: {
          status: 'READY',
          dataQuality: new Prisma.Decimal(1),
        },
      });
    } catch (error) {
      await this.prisma.knowledgeDocument.update({
        where: { id: document.id },
        data: { status: 'FAILED' },
      });
      await this.prisma.knowledgeChunk.updateMany({
        where: { documentId: document.id },
        data: { status: 'FAILED' },
      });
      await this.auditService.record({
        action: 'KNOWLEDGE_INGESTION_FAILED',
        entityUeid: document.ueid,
        description: 'Knowledge ingestion failed after chunk creation.',
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      });
      throw new ServiceUnavailableException(
        'Knowledge ingestion could not reach the vector index. The document is marked FAILED and can be retried.',
      );
    }

    await this.auditService.record({
      action: 'KNOWLEDGE_DOCUMENT_INGESTED',
      entityUeid: document.ueid,
      description: 'Knowledge document chunked, embedded and indexed.',
      metadata: {
        chunkCount: indexed.length,
        embeddingProvider: LocalEmbeddingService.provider,
      },
    });
    await this.eventBus.publish('knowledge.document.indexed', {
      documentUeid: document.ueid,
      chunkCount: indexed.length,
    });

    return {
      documentUeid: document.ueid,
      status: 'READY',
      chunkCount: indexed.length,
      collection: this.collectionName,
      embeddingProvider: LocalEmbeddingService.provider,
      embeddingModel: LocalEmbeddingService.model,
      chunks: indexed,
    };
  }

  async search(
    actorUeid: string,
    query: string,
    limit = 5,
  ): Promise<{
    query: string;
    collection: string;
    embeddingProvider: string;
    retrievalStatus: 'OK' | 'EMPTY_INDEX';
    results: KnowledgeSearchResult[];
  }> {
    const collectionExists = await this.qdrant.collectionExists(
      this.collectionName,
    );

    if (!collectionExists) {
      return {
        query,
        collection: this.collectionName,
        embeddingProvider: LocalEmbeddingService.provider,
        retrievalStatus: 'EMPTY_INDEX',
        results: [],
      };
    }

    let points;
    try {
      points = await this.qdrant.searchPoints(
        this.collectionName,
        this.embedding.embed(query),
        Math.min(Math.max(limit, 1), 20),
        {
          must: [{ key: 'ownerUeid', match: { value: actorUeid } }],
        },
      );
    } catch {
      throw new ServiceUnavailableException(
        'Knowledge retrieval is unavailable because the vector index could not be reached.',
      );
    }

    if (points.length === 0) {
      return {
        query,
        collection: this.collectionName,
        embeddingProvider: LocalEmbeddingService.provider,
        retrievalStatus: 'OK',
        results: [],
      };
    }

    const chunkUeids = points
      .map((point) => point.payload.chunkUeid)
      .filter((value): value is string => typeof value === 'string');

    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: {
        ueid: { in: chunkUeids },
        document: {
          source: {
            ownerUeid: actorUeid,
          },
        },
      },
      include: {
        document: {
          include: {
            source: true,
          },
        },
      },
    });

    const chunksByUeid = new Map(chunks.map((chunk) => [chunk.ueid, chunk]));

    const results: KnowledgeSearchResult[] = [];

    for (const point of points) {
      const chunkUeid = point.payload.chunkUeid;
      if (typeof chunkUeid !== 'string') {
        continue;
      }
      const chunk = chunksByUeid.get(chunkUeid);
      if (!chunk) {
        continue;
      }

      results.push({
        chunkUeid: chunk.ueid,
        documentUeid: chunk.document.ueid,
        documentTitle: chunk.document.title,
        sourceUeid: chunk.document.source.ueid,
        sourceName: chunk.document.source.name,
        chunkIndex: chunk.chunkIndex,
        score: Number(point.score.toFixed(6)),
        content: chunk.content,
      });
    }

    await this.auditService.record({
      action: 'KNOWLEDGE_SEARCH_EXECUTED',
      actor: actorUeid,
      description: 'Owner-scoped knowledge retrieval executed.',
      metadata: {
        resultCount: results.length,
        embeddingProvider: LocalEmbeddingService.provider,
      },
    });

    return {
      query,
      collection: this.collectionName,
      embeddingProvider: LocalEmbeddingService.provider,
      retrievalStatus: 'OK',
      results,
    };
  }

  async getDocumentStatus(actorUeid: string, documentUeid: string) {
    const document = await this.requireOwnedDocument(
      actorUeid,
      documentUeid,
    );

    return {
      documentUeid: document.ueid,
      status: document.status,
      title: document.title,
      updatedAt: document.updatedAt,
    };
  }

  private async deleteExistingChunks(
    actorUeid: string,
    documentUeid: string,
  ): Promise<void> {
    const document = await this.requireOwnedDocument(
      actorUeid,
      documentUeid,
    );

    if (await this.qdrant.collectionExists(this.collectionName)) {
      await this.qdrant.deletePointsByPayload(
        this.collectionName,
        'documentUeid',
        document.ueid,
      );
    }

    await this.prisma.knowledgeChunk.deleteMany({
      where: { documentId: document.id },
    });
  }

  private async requireOwnedSource(actorUeid: string, sourceUeid: string) {
    const source = await this.prisma.knowledgeSource.findFirst({
      where: {
        ueid: sourceUeid,
      },
    });

    if (!source || source.ownerUeid !== actorUeid) {
      throw new NotFoundException(`Knowledge source '${sourceUeid}' not found`);
    }

    return source;
  }

  private async requireOwnedDocument(
    actorUeid: string,
    documentUeid: string,
  ) {
    const document = await this.prisma.knowledgeDocument.findFirst({
      where: {
        ueid: documentUeid,
        source: {
          ownerUeid: actorUeid,
        },
      },
      include: { source: true },
    });

    if (!document) {
      throw new NotFoundException(
        `Knowledge document '${documentUeid}' not found`,
      );
    }

    return document;
  }
}
