import { PatternMemoryRepository } from './pattern-memory.repository';
import { createPatternObservationFixture } from './pattern-memory.fixture';
import { derivePatternMemoryIdentity } from './pattern-memory.identity';
import {
  PATTERN_MEMORY_QDRANT_COLLECTION,
  PatternMemoryIndexStatus,
} from './pattern-memory.types';
import { PatternObservation } from '../features/pattern-feature.types';

function makeInput(observation?: PatternObservation) {
  const obs = observation ?? createPatternObservationFixture();
  const id = derivePatternMemoryIdentity(obs);
  return {
    observationId: id.observationId,
    observationKey: id.observationKey,
    identityHash: id.identityHash,
    qdrantPointId: id.qdrantPointId,
    canonicalIdentity: id.canonical,
    observation: obs,
    vectorIndex: {
      status: 'PENDING' as PatternMemoryIndexStatus,
      pointId: id.qdrantPointId,
      collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
      lastIndexedAt: null,
      lastError: null,
    },
  };
}

function makeRow(overrides: Record<string, unknown> = {}) {
  const obs = createPatternObservationFixture();
  const id = derivePatternMemoryIdentity(obs);
  return {
    id: 'uuid-row-1',
    observationId: id.observationId,
    observationKey: id.observationKey,
    identityHash: id.identityHash,
    symbol: id.canonical.symbol,
    exchange: id.canonical.exchange,
    assetType: id.canonical.assetType,
    currency: id.canonical.currency,
    timeframe: id.canonical.timeframe,
    observedAt: new Date(id.canonical.timestamp),
    source: id.canonical.source,
    currentPrice: obs.currentPrice ?? null,
    contractVersion: obs.contractVersion,
    snapshotVersion: obs.metadata.snapshotVersion,
    vectorVersion: obs.metadata.vectorVersion,
    featureVocabularyVersion: obs.metadata.featureVocabularyVersion,
    memoryContractVersion: '006C-1.0',
    memorySchemaVersion: '006C-SCHEMA-1',
    memoryVectorVersion: '006C-VECTOR-1',
    semanticFingerprintKey: obs.semanticFingerprint.key,
    qualityScore: obs.quality.score,
    qualityValid: obs.quality.valid,
    qualityIssueCount: obs.quality.issueCount,
    featureCoverage: obs.quality.featureCoverage,
    missingFeatureCount: obs.quality.missingFeatureCount,
    invalidFeatureCount: obs.quality.invalidFeatureCount,
    staleData: obs.quality.staleData,
    timeframeCoverage: obs.quality.timeframeCoverage,
    featureNames: obs.featureVector.names as string[],
    featureValues: obs.featureVector.values as number[],
    featureAvailability: obs.featureVector.availability as string[],
    observation: obs as unknown as Record<string, unknown>,
    qdrantCollectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
    qdrantPointId: id.qdrantPointId,
    vectorIndexStatus: 'PENDING',
    vectorIndexedAt: null,
    vectorIndexError: null,
    storedAt: new Date('2026-10-04T10:15:01.000Z'),
    ...overrides,
  };
}

describe('006C-4 PatternMemoryRepository', () => {
  let prisma: any;
  let repository: PatternMemoryRepository;

  beforeEach(() => {
    prisma = {
      historicalPatternMemory: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
    };
    repository = new PatternMemoryRepository(prisma as any);
  });

  // --- First-insert scenario ---------------------------------------------

  describe('save — first insert', () => {
    it('returns created=true and maps the row on first insert', async () => {
      const input = makeInput();
      const row = makeRow();
      prisma.historicalPatternMemory.create.mockResolvedValue(row);

      const result = await repository.save(input);

      expect(result.created).toBe(true);
      expect(result.record.observationId).toBe(input.observationId);
      expect(result.record.vectorIndex.status).toBe('PENDING');
    });

    it('passes all canonical identity fields to the Prisma create call', async () => {
      const input = makeInput();
      prisma.historicalPatternMemory.create.mockResolvedValue(makeRow());

      await repository.save(input);

      const data = prisma.historicalPatternMemory.create.mock.calls[0][0].data;
      expect(data.observationId).toBe(input.observationId);
      expect(data.observationKey).toBe(input.observationKey);
      expect(data.identityHash).toBe(input.identityHash);
      expect(data.symbol).toBe(input.canonicalIdentity.symbol);
      expect(data.exchange).toBe(input.canonicalIdentity.exchange);
      expect(data.source).toBe(input.canonicalIdentity.source);
      expect(data.vectorIndexStatus).toBe('PENDING');
    });

    it('serialises the full 006B observation as JSON', async () => {
      const input = makeInput();
      prisma.historicalPatternMemory.create.mockResolvedValue(makeRow());

      await repository.save(input);

      const data = prisma.historicalPatternMemory.create.mock.calls[0][0].data;
      expect(data.observation).toBeTruthy();
      expect(typeof data.observation).toBe('object');
    });
  });

  // --- Duplicate / idempotency scenario ---------------------------------

  describe('save — duplicate / idempotency', () => {
    it('returns created=false and the existing record when a P2002 unique violation occurs', async () => {
      const input = makeInput();
      const existingRow = makeRow();
      prisma.historicalPatternMemory.create.mockRejectedValue({ code: 'P2002' });
      prisma.historicalPatternMemory.findFirst.mockResolvedValue(existingRow);

      const result = await repository.save(input);

      expect(result.created).toBe(false);
      expect(result.record.observationId).toBe(existingRow.observationId);
    });

    it('uses OR query to find the existing record by any of the three unique keys', async () => {
      const input = makeInput();
      prisma.historicalPatternMemory.create.mockRejectedValue({ code: 'P2002' });
      prisma.historicalPatternMemory.findFirst.mockResolvedValue(makeRow());

      await repository.save(input);

      const where =
        prisma.historicalPatternMemory.findFirst.mock.calls[0][0].where;
      expect(where.OR).toHaveLength(3);
      expect(where.OR).toEqual(
        expect.arrayContaining([
          { observationId: input.observationId },
          { observationKey: input.observationKey },
          { identityHash: input.identityHash },
        ]),
      );
    });

    it('re-throws non-unique-constraint errors', async () => {
      const input = makeInput();
      prisma.historicalPatternMemory.create.mockRejectedValue(
        new Error('Connection timeout'),
      );

      await expect(repository.save(input)).rejects.toThrow('Connection timeout');
    });
  });

  // --- Point lookups -----------------------------------------------------

  describe('findByObservationId', () => {
    it('returns the mapped record when found', async () => {
      const row = makeRow();
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(row);

      const result = await repository.findByObservationId(row.observationId);

      expect(result).not.toBeNull();
      expect(result!.observationId).toBe(row.observationId);
    });

    it('returns null when the record is not found', async () => {
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(null);

      const result = await repository.findByObservationId('PMEM-not-found');

      expect(result).toBeNull();
    });
  });

  describe('findByObservationKey', () => {
    it('resolves to the matching record', async () => {
      const row = makeRow();
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(row);

      const result = await repository.findByObservationKey(row.observationKey);

      expect(result).not.toBeNull();
      expect(result!.observationKey).toBe(row.observationKey);
    });
  });

  describe('findByIdentityHash', () => {
    it('resolves to the matching record', async () => {
      const row = makeRow();
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(row);

      const result = await repository.findByIdentityHash(row.identityHash);

      expect(result).not.toBeNull();
    });
  });

  // --- Query / filtering -------------------------------------------------

  describe('findByQuery', () => {
    it('returns all records for an empty query', async () => {
      const rows = [makeRow(), makeRow()];
      prisma.historicalPatternMemory.findMany.mockResolvedValue(rows);

      const result = await repository.findByQuery({});

      expect(result).toHaveLength(2);
    });

    it('applies symbol and timeframe filters', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findByQuery({ symbol: 'TCS', timeframe: '15M' });

      const where =
        prisma.historicalPatternMemory.findMany.mock.calls[0][0].where;
      expect(where.symbol).toBe('TCS');
      expect(where.timeframe).toBe('15M');
    });

    it('normalises symbol to uppercase and source to lowercase', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findByQuery({ symbol: 'reliance', source: 'FIXTURE.MARKET' });

      const where =
        prisma.historicalPatternMemory.findMany.mock.calls[0][0].where;
      expect(where.symbol).toBe('RELIANCE');
      expect(where.source).toBe('fixture.market');
    });

    it('applies requireValidQuality filter', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findByQuery({ requireValidQuality: true });

      const where =
        prisma.historicalPatternMemory.findMany.mock.calls[0][0].where;
      expect(where.qualityValid).toBe(true);
    });

    it('applies requireCompleteFeatureVector filter', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findByQuery({ requireCompleteFeatureVector: true });

      const where =
        prisma.historicalPatternMemory.findMany.mock.calls[0][0].where;
      expect(where.featureCoverage).toBe(1);
      expect(where.missingFeatureCount).toBe(0);
      expect(where.invalidFeatureCount).toBe(0);
      expect(where.staleData).toBe(false);
    });

    it('applies observedFrom / observedTo time range', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findByQuery({
        observedFrom: '2026-09-01T00:00:00.000Z',
        observedTo: '2026-10-01T00:00:00.000Z',
      });

      const where =
        prisma.historicalPatternMemory.findMany.mock.calls[0][0].where;
      expect(where.observedAt.gte).toEqual(new Date('2026-09-01T00:00:00.000Z'));
      expect(where.observedAt.lte).toEqual(new Date('2026-10-01T00:00:00.000Z'));
    });

    it('throws on an invalid observedFrom timestamp', async () => {
      await expect(
        repository.findByQuery({ observedFrom: 'not-a-date' }),
      ).rejects.toThrow();
    });

    it('clamps the default limit to 100', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findByQuery({});

      const take = prisma.historicalPatternMemory.findMany.mock.calls[0][0].take;
      expect(take).toBe(100);
    });

    it('clamps limit to a maximum of 500', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findByQuery({ limit: 9999 });

      const take = prisma.historicalPatternMemory.findMany.mock.calls[0][0].take;
      expect(take).toBe(500);
    });

    it('throws on a non-positive integer limit', async () => {
      await expect(repository.findByQuery({ limit: 0 })).rejects.toThrow();
      await expect(repository.findByQuery({ limit: -5 })).rejects.toThrow();
    });
  });

  // --- Vector index lifecycle --------------------------------------------

  describe('updateVectorIndex — immutability contract', () => {
    it('only updates vector lifecycle fields, not observation-time data', async () => {
      const row = makeRow({ vectorIndexStatus: 'INDEXED' });
      prisma.historicalPatternMemory.update.mockResolvedValue(row);

      await repository.updateVectorIndex('obs-1', {
        status: 'INDEXED',
        pointId: 'uuid-123',
        collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
        lastIndexedAt: '2026-10-04T10:15:02.000Z',
        lastError: null,
      });

      const updateData =
        prisma.historicalPatternMemory.update.mock.calls[0][0].data;
      expect(Object.keys(updateData)).toEqual(
        expect.arrayContaining([
          'qdrantCollectionName',
          'qdrantPointId',
          'vectorIndexStatus',
          'vectorIndexedAt',
          'vectorIndexError',
        ]),
      );
      // Must never update observation-time data
      expect(updateData).not.toHaveProperty('observation');
      expect(updateData).not.toHaveProperty('featureValues');
      expect(updateData).not.toHaveProperty('observedAt');
      expect(updateData).not.toHaveProperty('symbol');
    });
  });

  // --- Recovery candidates -----------------------------------------------

  describe('findIndexRecoveryCandidates', () => {
    it('queries only PENDING and FAILED status records', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findIndexRecoveryCandidates(50);

      const where =
        prisma.historicalPatternMemory.findMany.mock.calls[0][0].where;
      expect(where.vectorIndexStatus.in).toEqual(['PENDING', 'FAILED']);
    });

    it('respects the provided limit', async () => {
      prisma.historicalPatternMemory.findMany.mockResolvedValue([]);

      await repository.findIndexRecoveryCandidates(25);

      const take =
        prisma.historicalPatternMemory.findMany.mock.calls[0][0].take;
      expect(take).toBe(25);
    });
  });

  // --- toRecord mapping -------------------------------------------------

  describe('toRecord mapping', () => {
    it('maps the storedAt timestamp from the database row', async () => {
      const row = makeRow();
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(row);

      const result = await repository.findByObservationId(row.observationId);

      expect(result!.storedAt).toBe(row.storedAt.toISOString());
    });

    it('maps a null vectorIndexedAt correctly', async () => {
      const row = makeRow({ vectorIndexedAt: null });
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(row);

      const result = await repository.findByObservationId(row.observationId);

      expect(result!.vectorIndex.lastIndexedAt).toBeNull();
    });

    it('throws on an unknown vectorIndexStatus stored in the database', async () => {
      const row = makeRow({ vectorIndexStatus: 'CORRUPTED' });
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(row);

      await expect(
        repository.findByObservationId(row.observationId),
      ).rejects.toThrow();
    });

    it('maps qdrantCollectionName to the default when null in the database', async () => {
      const row = makeRow({ qdrantCollectionName: null });
      prisma.historicalPatternMemory.findUnique.mockResolvedValue(row);

      const result = await repository.findByObservationId(row.observationId);

      expect(result!.vectorIndex.collectionName).toBe(PATTERN_MEMORY_QDRANT_COLLECTION);
    });
  });
});
