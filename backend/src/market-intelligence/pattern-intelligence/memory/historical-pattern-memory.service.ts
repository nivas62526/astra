import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../audit/audit.service';
import { QdrantService } from '../../../common/qdrant/qdrant.service';
import { EventBusService } from '../../../events/event-bus.service';
import {
  assertValidPatternObservation,
} from '../features/pattern-observation.validator';
import { PatternObservation } from '../features/pattern-feature.types';
import { derivePatternMemoryIdentity } from './pattern-memory.identity';
import {
  HistoricalPatternMemoryRecord,
  PATTERN_MEMORY_QDRANT_COLLECTION,
  PATTERN_MEMORY_VECTOR_SIZE,
  PatternMemoryIndexRecoveryResult,
  PatternMemoryQuery,
  PatternMemoryStoreResult,
  PatternMemoryVectorIndex,
} from './pattern-memory.types';
import {
  PatternMemoryRepository,
} from './pattern-memory.repository';

@Injectable()
export class HistoricalPatternMemoryService {
  constructor(
    private readonly repository: PatternMemoryRepository,
    private readonly qdrant: QdrantService,
    private readonly audit: AuditService,
    private readonly events: EventBusService,
  ) {}

  /**
   * Persists the immutable source-of-truth record before any vector work.
   * A Qdrant problem is captured as lifecycle state, never data loss.
   */
  async remember(
    observation: PatternObservation,
  ): Promise<PatternMemoryStoreResult> {
    assertValidPatternObservation(observation);
    this.assertVectorContract(observation);

    const identity = derivePatternMemoryIdentity(observation);
    const initialIndex = this.initialIndex(observation, identity.qdrantPointId);
    const persisted = await this.repository.save({
      observationId: identity.observationId,
      observationKey: identity.observationKey,
      identityHash: identity.identityHash,
      qdrantPointId: identity.qdrantPointId,
      canonicalIdentity: identity.canonical,
      observation,
      vectorIndex: initialIndex,
    });

    if (!persisted.created) {
      return {
        record: persisted.record,
        created: false,
        vectorIndex: persisted.record.vectorIndex,
      };
    }

    await this.audit.record({
      action: 'PATTERN_MEMORY_STORED',
      entityUeid: persisted.record.observationId,
      description: 'Immutable historical pattern observation stored.',
      metadata: {
        symbol: persisted.record.identity.symbol,
        timeframe: persisted.record.identity.timeframe,
        identityHash: persisted.record.identityHash,
      },
    });
    await this.events.publish('market.pattern-memory.stored', {
      observationId: persisted.record.observationId,
      identityHash: persisted.record.identityHash,
    });

    const indexed = await this.indexRecord(persisted.record);

    return {
      record: indexed,
      created: true,
      vectorIndex: indexed.vectorIndex,
    };
  }

  async find(
    query: PatternMemoryQuery = {},
  ): Promise<HistoricalPatternMemoryRecord[]> {
    return this.repository.findByQuery(query);
  }

  async count(query: PatternMemoryQuery = {}): Promise<number> {
    return this.repository.count(query);
  }

  /** Re-attempts only records whose source data already exists in PostgreSQL. */
  async recoverVectorIndexes(
    limit = 100,
  ): Promise<PatternMemoryIndexRecoveryResult> {
    const candidates = await this.repository.findIndexRecoveryCandidates(limit);
    let indexed = 0;
    let failed = 0;
    let skipped = 0;

    for (const candidate of candidates) {
      if (candidate.vectorIndex.status === 'NOT_ELIGIBLE') {
        skipped += 1;
        continue;
      }

      const result = await this.indexRecord(candidate);

      if (result.vectorIndex.status === 'INDEXED') {
        indexed += 1;
      } else if (result.vectorIndex.status === 'FAILED') {
        failed += 1;
      } else {
        skipped += 1;
      }
    }

    return {
      examined: candidates.length,
      indexed,
      failed,
      skipped,
    };
  }

  private async indexRecord(
    record: HistoricalPatternMemoryRecord,
  ): Promise<HistoricalPatternMemoryRecord> {
    if (record.vectorIndex.status === 'NOT_ELIGIBLE') {
      return record;
    }

    const pointId = record.vectorIndex.pointId;

    if (!pointId) {
      return this.repository.updateVectorIndex(
        record.observationId,
        this.failedIndex('Missing deterministic Qdrant point ID.'),
      );
    }

    try {
      await this.qdrant.ensureCollection(
        PATTERN_MEMORY_QDRANT_COLLECTION,
        PATTERN_MEMORY_VECTOR_SIZE,
      );
      await this.qdrant.upsertPoint(
        PATTERN_MEMORY_QDRANT_COLLECTION,
        pointId,
        record.observation.featureVector.values,
        this.toQdrantPayload(record),
      );

      const updated = await this.repository.updateVectorIndex(
        record.observationId,
        {
          status: 'INDEXED',
          pointId,
          collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
          lastIndexedAt: new Date().toISOString(),
          lastError: null,
        },
      );

      await this.events.publish('market.pattern-memory.indexed', {
        observationId: updated.observationId,
        pointId,
      });

      return updated;
    } catch (error) {
      const failed = await this.repository.updateVectorIndex(
        record.observationId,
        this.failedIndex(errorMessage(error), pointId),
      );

      await this.events.publish('market.pattern-memory.index-failed', {
        observationId: failed.observationId,
        reason: failed.vectorIndex.lastError,
      });

      return failed;
    }
  }

  private initialIndex(
    observation: PatternObservation,
    pointId: string,
  ): PatternMemoryVectorIndex {
    if (!observation.quality.valid) {
      return {
        status: 'NOT_ELIGIBLE',
        pointId: null,
        collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
        lastIndexedAt: null,
        lastError: 'Observation quality is not eligible for vector indexing.',
      };
    }

    return {
      status: 'PENDING',
      pointId,
      collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
      lastIndexedAt: null,
      lastError: null,
    };
  }

  private failedIndex(
    reason: string,
    pointId: string | null = null,
  ): PatternMemoryVectorIndex {
    return {
      status: 'FAILED',
      pointId,
      collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
      lastIndexedAt: null,
      // Keep database values bounded even if a dependency returns a large body.
      lastError: reason.slice(0, 1000),
    };
  }

  private toQdrantPayload(
    record: HistoricalPatternMemoryRecord,
  ): Record<string, string | number | boolean> {
    const observation = record.observation;

    return {
      observationId: record.observationId,
      identityHash: record.identityHash,
      symbol: record.identity.symbol,
      exchange: record.identity.exchange,
      assetType: record.identity.assetType,
      currency: record.identity.currency,
      timeframe: record.identity.timeframe,
      observedAt: record.identity.timestamp,
      source: record.identity.source,
      semanticFingerprintKey: observation.semanticFingerprint.key,
      qualityScore: observation.quality.score,
      qualityValid: observation.quality.valid,
      contractVersion: observation.contractVersion,
      snapshotVersion: observation.metadata.snapshotVersion,
      vectorVersion: observation.metadata.vectorVersion,
      featureVocabularyVersion:
        observation.metadata.featureVocabularyVersion,
    };
  }

  private assertVectorContract(observation: PatternObservation): void {
    const vector = observation.featureVector;

    if (vector.values.length !== PATTERN_MEMORY_VECTOR_SIZE) {
      throw new Error(
        `006C requires exactly ${PATTERN_MEMORY_VECTOR_SIZE} pattern features.`,
      );
    }

    if (
      vector.values.some(
        (value) =>
          !Number.isFinite(value) || value < 0 || value > 1,
      )
    ) {
      throw new Error(
        '006C pattern-memory vectors must contain finite normalized values.',
      );
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown indexing error.';
}
