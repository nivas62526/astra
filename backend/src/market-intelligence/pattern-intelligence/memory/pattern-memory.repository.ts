import { Injectable } from '@nestjs/common';
import {
  HistoricalPatternMemory,
  Prisma,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import {
  HistoricalPatternMemoryRecord,
  PATTERN_MEMORY_QDRANT_COLLECTION,
  PatternMemoryIndexStatus,
  PatternMemoryQuery,
  PatternMemoryVectorIndex,
} from './pattern-memory.types';
import { PatternObservation } from '../features/pattern-feature.types';

export interface PatternMemoryPersistenceInput {
  readonly observationId: string;
  readonly observationKey: string;
  readonly identityHash: string;
  readonly qdrantPointId: string;
  readonly canonicalIdentity: {
    readonly symbol: string;
    readonly exchange: string;
    readonly assetType: string;
    readonly currency: string;
    readonly timeframe: string;
    readonly timestamp: string;
    readonly source: string;
  };
  readonly observation: PatternObservation;
  readonly vectorIndex: PatternMemoryVectorIndex;
}

export class PatternMemoryRepositoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PatternMemoryRepositoryError';
  }
}

/**
 * The only PostgreSQL boundary for 006C historical observations. The
 * repository never updates observation-time data; it only transitions vector
 * index lifecycle fields after a record exists.
 */
@Injectable()
export class PatternMemoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async save(
    input: PatternMemoryPersistenceInput,
  ): Promise<{
    record: HistoricalPatternMemoryRecord;
    created: boolean;
  }> {
    try {
      const row = await this.prisma.historicalPatternMemory.create({
        data: {
          observationId: input.observationId,
          observationKey: input.observationKey,
          identityHash: input.identityHash,
          symbol: input.canonicalIdentity.symbol,
          exchange: input.canonicalIdentity.exchange,
          assetType: input.canonicalIdentity.assetType,
          currency: input.canonicalIdentity.currency,
          timeframe: input.canonicalIdentity.timeframe,
          observedAt: new Date(input.canonicalIdentity.timestamp),
          source: input.canonicalIdentity.source,
          currentPrice: input.observation.currentPrice,
          contractVersion: input.observation.contractVersion,
          snapshotVersion: input.observation.metadata.snapshotVersion,
          vectorVersion: input.observation.metadata.vectorVersion,
          featureVocabularyVersion:
            input.observation.metadata.featureVocabularyVersion,
          memoryContractVersion: '006C-1.0',
          memorySchemaVersion: '006C-SCHEMA-1',
          memoryVectorVersion: '006C-VECTOR-1',
          semanticFingerprintKey:
            input.observation.semanticFingerprint.key,
          qualityScore: input.observation.quality.score,
          qualityValid: input.observation.quality.valid,
          qualityIssueCount: input.observation.quality.issueCount,
          featureCoverage:
            input.observation.quality.featureCoverage,
          missingFeatureCount:
            input.observation.quality.missingFeatureCount,
          invalidFeatureCount:
            input.observation.quality.invalidFeatureCount,
          staleData: input.observation.quality.staleData,
          timeframeCoverage:
            input.observation.quality.timeframeCoverage,
          featureNames: [...input.observation.featureVector.names],
          featureValues: [...input.observation.featureVector.values],
          featureAvailability: [
            ...input.observation.featureVector.availability,
          ],
          observation: this.serializeObservation(input.observation),
          qdrantCollectionName:
            input.vectorIndex.collectionName,
          qdrantPointId: input.qdrantPointId,
          vectorIndexStatus: input.vectorIndex.status,
          vectorIndexedAt: input.vectorIndex.lastIndexedAt
            ? new Date(input.vectorIndex.lastIndexedAt)
            : null,
          vectorIndexError: input.vectorIndex.lastError,
        },
      });

      return { record: this.toRecord(row), created: true };
    } catch (error) {
      if (!isUniqueConstraint(error)) {
        throw error;
      }

      const existing = await this.prisma.historicalPatternMemory.findFirst({
        where: {
          OR: [
            { observationId: input.observationId },
            { observationKey: input.observationKey },
            { identityHash: input.identityHash },
          ],
        },
      });

      if (!existing) {
        throw error;
      }

      return { record: this.toRecord(existing), created: false };
    }
  }

  async findByObservationId(
    observationId: string,
  ): Promise<HistoricalPatternMemoryRecord | null> {
    const row = await this.prisma.historicalPatternMemory.findUnique({
      where: { observationId },
    });

    return row ? this.toRecord(row) : null;
  }

  async findByObservationKey(
    observationKey: string,
  ): Promise<HistoricalPatternMemoryRecord | null> {
    const row = await this.prisma.historicalPatternMemory.findUnique({
      where: { observationKey },
    });

    return row ? this.toRecord(row) : null;
  }

  async findByIdentityHash(
    identityHash: string,
  ): Promise<HistoricalPatternMemoryRecord | null> {
    const row = await this.prisma.historicalPatternMemory.findUnique({
      where: { identityHash },
    });

    return row ? this.toRecord(row) : null;
  }

  async findByQuery(
    query: PatternMemoryQuery = {},
  ): Promise<HistoricalPatternMemoryRecord[]> {
    const where = this.toWhere(query);
    const rows = await this.prisma.historicalPatternMemory.findMany({
      where,
      orderBy: [{ observedAt: 'asc' }, { observationId: 'asc' }],
      skip: Math.max(0, query.offset ?? 0),
      take: clampLimit(query.limit),
    });

    return rows.map((row) => this.toRecord(row));
  }

  async count(query: PatternMemoryQuery = {}): Promise<number> {
    return this.prisma.historicalPatternMemory.count({
      where: this.toWhere(query),
    });
  }

  async findIndexRecoveryCandidates(
    limit = 100,
  ): Promise<HistoricalPatternMemoryRecord[]> {
    const rows = await this.prisma.historicalPatternMemory.findMany({
      where: {
        vectorIndexStatus: {
          in: ['PENDING', 'FAILED'],
        },
      },
      orderBy: [{ storedAt: 'asc' }, { observationId: 'asc' }],
      take: clampLimit(limit),
    });

    return rows.map((row) => this.toRecord(row));
  }

  async updateVectorIndex(
    observationId: string,
    vectorIndex: PatternMemoryVectorIndex,
  ): Promise<HistoricalPatternMemoryRecord> {
    const row = await this.prisma.historicalPatternMemory.update({
      where: { observationId },
      data: {
        qdrantCollectionName: vectorIndex.collectionName,
        qdrantPointId: vectorIndex.pointId,
        vectorIndexStatus: vectorIndex.status,
        vectorIndexedAt: vectorIndex.lastIndexedAt
          ? new Date(vectorIndex.lastIndexedAt)
          : null,
        vectorIndexError: vectorIndex.lastError,
      },
    });

    return this.toRecord(row);
  }

  private toWhere(
    query: PatternMemoryQuery,
  ): Prisma.HistoricalPatternMemoryWhereInput {
    const where: Prisma.HistoricalPatternMemoryWhereInput = {};

    if (query.symbol) where.symbol = query.symbol.trim().toUpperCase();
    if (query.exchange) where.exchange = query.exchange.trim().toUpperCase();
    if (query.assetType) where.assetType = query.assetType.trim().toUpperCase();
    if (query.currency) where.currency = query.currency.trim().toUpperCase();
    if (query.timeframe) where.timeframe = query.timeframe.trim().toUpperCase();
    if (query.source) where.source = query.source.trim().toLowerCase();
    if (query.semanticFingerprintKey) {
      where.semanticFingerprintKey = query.semanticFingerprintKey;
    }
    if (query.requireValidQuality) where.qualityValid = true;
    if (query.requireCompleteFeatureVector) {
      where.featureCoverage = 1;
      where.missingFeatureCount = 0;
      where.invalidFeatureCount = 0;
      where.staleData = false;
    }

    const observedAt: Prisma.DateTimeFilter = {};
    if (query.observedFrom) observedAt.gte = parseDate(query.observedFrom);
    if (query.observedTo) observedAt.lte = parseDate(query.observedTo);
    if (Object.keys(observedAt).length > 0) where.observedAt = observedAt;

    return where;
  }

  private serializeObservation(
    observation: PatternObservation,
  ): Prisma.InputJsonValue {
    try {
      return JSON.parse(JSON.stringify(observation)) as Prisma.InputJsonValue;
    } catch {
      throw new PatternMemoryRepositoryError(
        'Pattern-memory observation must be JSON serializable.',
      );
    }
  }

  private toRecord(
    row: HistoricalPatternMemory,
  ): HistoricalPatternMemoryRecord {
    const indexStatus = toIndexStatus(row.vectorIndexStatus);

    return {
      observationId: row.observationId,
      observationKey: row.observationKey,
      identityHash: row.identityHash,
      observation: row.observation as unknown as PatternObservation,
      identity: {
        symbol: row.symbol,
        exchange: row.exchange,
        assetType: row.assetType as PatternObservation['identity']['assetType'],
        currency: row.currency,
        timeframe: row.timeframe as PatternObservation['identity']['timeframe'],
        timestamp: row.observedAt.toISOString(),
        source: row.source,
      },
      storedAt: row.storedAt.toISOString(),
      vectorIndex: {
        status: indexStatus,
        pointId: row.qdrantPointId,
        collectionName:
          row.qdrantCollectionName ?? PATTERN_MEMORY_QDRANT_COLLECTION,
        lastIndexedAt: row.vectorIndexedAt?.toISOString() ?? null,
        lastError: row.vectorIndexError,
      },
    };
  }
}

function parseDate(value: string): Date {
  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throw new PatternMemoryRepositoryError(
      'Pattern-memory query timestamps must be valid ISO-8601 values.',
    );
  }

  return parsed;
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined) return 100;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new PatternMemoryRepositoryError(
      'Pattern-memory query limit must be a positive integer.',
    );
  }

  return Math.min(limit, 500);
}

function toIndexStatus(value: string): PatternMemoryIndexStatus {
  if (
    value === 'NOT_ELIGIBLE' ||
    value === 'PENDING' ||
    value === 'INDEXED' ||
    value === 'FAILED'
  ) {
    return value;
  }

  throw new PatternMemoryRepositoryError(
    `Unknown persisted pattern-memory index status '${value}'.`,
  );
}

function isUniqueConstraint(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
