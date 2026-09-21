export interface EntityMetadata {
  ueid: string;
  entityType: string;
  version: number;
  status: string;
  source?: string | null;
  confidence?: number | null;
  dataQuality?: number | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
}