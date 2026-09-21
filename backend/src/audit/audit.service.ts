import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma/prisma.service';
import { UeidService } from '../common/ueid/ueid.service';
import { RequestContextService } from '../common/request-context/request-context.service';
import { Prisma } from '../generated/prisma/client';
import { CreateAuditLogInput } from './audit.types';

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ueidService: UeidService,
    private readonly requestContext: RequestContextService,
  ) {}

  async record(input: CreateAuditLogInput) {
    return this.prisma.auditLog.create({
      data: {
        ueid: this.ueidService.generate('AUD'),
        entityType: 'AUDIT_LOG',
        action: input.action,
        actor: input.actor ?? this.requestContext.get()?.actorUeid ?? 'SYSTEM',
        entityUeid: input.entityUeid,
        description: input.description,
        metadata: this.buildMetadata(input.metadata),
      },
    });
  }

  async findRecent(limit = 100) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 500),
    });
  }

  private buildMetadata(
    metadata: CreateAuditLogInput['metadata'],
  ): Prisma.InputJsonObject {
    const context = this.requestContext.get();
    const result: Record<string, Prisma.InputJsonValue | null> = {};

    for (const [key, value] of Object.entries(this.asObject(metadata))) {
      if (value !== undefined) {
        result[key] = value;
      }
    }

    if (context?.requestId) {
      result.requestId = context.requestId;
    }

    if (context?.traceId) {
      result.traceId = context.traceId;
    }

    return result as Prisma.InputJsonObject;
  }

  private asObject(
    metadata: CreateAuditLogInput['metadata'],
  ): Prisma.InputJsonObject {
    if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
      return metadata as Prisma.InputJsonObject;
    }

    return metadata === undefined ? {} : { value: metadata };
  }
}
