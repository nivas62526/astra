jest.mock('../../../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { HistoricalPatternMemoryService } from './historical-pattern-memory.service';
import { createPatternObservationFixture } from './pattern-memory.fixture';
import { derivePatternMemoryIdentity } from './pattern-memory.identity';
import {
  HistoricalPatternMemoryRecord,
  PATTERN_MEMORY_QDRANT_COLLECTION,
  PatternMemoryVectorIndex,
} from './pattern-memory.types';

function record(
  index: PatternMemoryVectorIndex = {
    status: 'PENDING',
    pointId: derivePatternMemoryIdentity(
      createPatternObservationFixture(),
    ).qdrantPointId,
    collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
    lastIndexedAt: null,
    lastError: null,
  },
): HistoricalPatternMemoryRecord {
  const observation = createPatternObservationFixture();
  const identity = derivePatternMemoryIdentity(observation);

  return {
    observationId: identity.observationId,
    observationKey: identity.observationKey,
    identityHash: identity.identityHash,
    observation,
    identity: observation.identity,
    storedAt: '2026-10-04T10:15:01.000Z',
    vectorIndex: index,
  };
}

describe('HistoricalPatternMemoryService', () => {
  let repository: any;
  let qdrant: any;
  let audit: any;
  let events: any;
  let service: HistoricalPatternMemoryService;

  beforeEach(() => {
    repository = {
      save: jest.fn(),
      findByQuery: jest.fn(),
      count: jest.fn(),
      findIndexRecoveryCandidates: jest.fn(),
      updateVectorIndex: jest.fn(),
    };
    qdrant = {
      ensureCollection: jest.fn(),
      upsertPoint: jest.fn(),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    events = { publish: jest.fn().mockResolvedValue(undefined) };
    service = new HistoricalPatternMemoryService(
      repository,
      qdrant,
      audit,
      events,
    );
  });

  it('persists first, then indexes the canonical 55-feature vector', async () => {
    const pending = record();
    const indexed = record({
      ...pending.vectorIndex,
      status: 'INDEXED',
      lastIndexedAt: '2026-10-04T10:15:02.000Z',
    });
    repository.save.mockResolvedValue({ record: pending, created: true });
    repository.updateVectorIndex.mockResolvedValue(indexed);

    const result = await service.remember(pending.observation);

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        identityHash: pending.identityHash,
        observationId: pending.observationId,
      }),
    );
    expect(qdrant.ensureCollection).toHaveBeenCalledWith(
      PATTERN_MEMORY_QDRANT_COLLECTION,
      55,
    );
    expect(qdrant.upsertPoint).toHaveBeenCalledWith(
      PATTERN_MEMORY_QDRANT_COLLECTION,
      pending.vectorIndex.pointId,
      pending.observation.featureVector.values,
      expect.objectContaining({ observationId: pending.observationId }),
    );
    expect(result.vectorIndex.status).toBe('INDEXED');
  });

  it('is idempotent and never re-indexes an existing immutable observation', async () => {
    const existing = record({
      ...record().vectorIndex,
      status: 'INDEXED',
      lastIndexedAt: '2026-10-04T10:15:02.000Z',
    });
    repository.save.mockResolvedValue({ record: existing, created: false });

    const result = await service.remember(existing.observation);

    expect(result.created).toBe(false);
    expect(qdrant.upsertPoint).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('keeps PostgreSQL data when Qdrant indexing fails', async () => {
    const pending = record();
    repository.save.mockResolvedValue({ record: pending, created: true });
    qdrant.ensureCollection.mockRejectedValue(
      new Error('Qdrant unavailable'),
    );
    repository.updateVectorIndex.mockImplementation(
      async (_id: string, vectorIndex: PatternMemoryVectorIndex) =>
        record(vectorIndex),
    );

    const result = await service.remember(pending.observation);

    expect(result.created).toBe(true);
    expect(result.vectorIndex.status).toBe('FAILED');
    expect(result.vectorIndex.lastError).toContain('Qdrant unavailable');
    expect(events.publish).toHaveBeenCalledWith(
      'market.pattern-memory.index-failed',
      expect.any(Object),
    );
  });

  it('does not index observations that are not quality eligible', async () => {
    const observation = createPatternObservationFixture({
      quality: {
        ...createPatternObservationFixture().quality,
        valid: false,
      },
    });
    const notEligible = record({
      status: 'NOT_ELIGIBLE',
      pointId: null,
      collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
      lastIndexedAt: null,
      lastError: 'Observation quality is not eligible for vector indexing.',
    });
    repository.save.mockResolvedValue({ record: notEligible, created: true });

    const result = await service.remember(observation);

    expect(result.vectorIndex.status).toBe('NOT_ELIGIBLE');
    expect(qdrant.ensureCollection).not.toHaveBeenCalled();
  });

  it('rejects a vector that is not the frozen 55-feature contract', async () => {
    const observation = createPatternObservationFixture({
      featureVector: {
        ...createPatternObservationFixture().featureVector,
        names: ['only-one'],
        values: [0.5],
        availability: ['AVAILABLE'],
      },
    });

    await expect(service.remember(observation)).rejects.toThrow();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('retries failed and pending vector records without altering observations', async () => {
    const pending = record();
    const failed = record({
      ...pending.vectorIndex,
      status: 'FAILED',
      lastError: 'previous failure',
    });
    repository.findIndexRecoveryCandidates.mockResolvedValue([
      pending,
      failed,
    ]);
    repository.updateVectorIndex.mockImplementation(
      async (_id: string, vectorIndex: PatternMemoryVectorIndex) =>
        record(vectorIndex),
    );

    const result = await service.recoverVectorIndexes();

    expect(result).toEqual({
      examined: 2,
      indexed: 2,
      failed: 0,
      skipped: 0,
    });
    expect(qdrant.upsertPoint).toHaveBeenCalledTimes(2);
  });
});
