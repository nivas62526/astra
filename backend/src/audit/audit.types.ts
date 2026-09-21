import { Prisma } from '../generated/prisma/client';

export interface CreateAuditLogInput {
  action: string;
  entityUeid?: string;
  description?: string;
  metadata?: Prisma.InputJsonValue;
  actor?: string;
}
