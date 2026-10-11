import { QdrantService } from './qdrant.service';

describe('QdrantService', () => {
  let service: QdrantService;
  let client: any;
  let logger: any;
  let config: any;

  beforeEach(() => {
    logger = {
      warn: jest.fn(),
    };

    config = {
      getOrThrow: jest.fn((key: string) => {
        const values: Record<string, unknown> = {
          'qdrant.url': 'http://localhost:6333',
          'qdrant.requestTimeoutMs': 1000,
          'qdrant.collectionPrefix': 'astra_',
        };

        return values[key];
      }),
      get: jest.fn(),
    };

    service = new QdrantService(config, logger);

    client = {
      getCollections: jest.fn(),
      getCollection: jest.fn(),
      createCollection: jest.fn(),
      deleteCollection: jest.fn(),
      upsert: jest.fn(),
    };

    (service as any).client = client;
  });

  it('should return the Qdrant client', () => {
    expect(service.getClient()).toBe(client);
  });

  it('should return collections', async () => {
    const collections = {
      collections: [{ name: 'astra_test' }],
    };

    client.getCollections.mockResolvedValue(collections);

    await expect(service.getCollections()).resolves.toEqual(collections);
  });

  it('should create a valid collection', async () => {
    client.createCollection.mockResolvedValue(true);

    await expect(
      service.createCollection('astra_vectors', 1536),
    ).resolves.toBe(true);

    expect(client.createCollection).toHaveBeenCalledWith(
      'astra_vectors',
      {
        vectors: {
          size: 1536,
          distance: 'Cosine',
        },
      },
    );
  });

  it('should reject invalid collection names', async () => {
    await expect(
      service.createCollection('INVALID_NAME', 1536),
    ).rejects.toThrow(
      "Qdrant collection names must start with 'astra_'",
    );
  });

  it('should reject collection names with invalid characters', async () => {
    await expect(
      service.deleteCollection('astra_INVALID'),
    ).rejects.toThrow();
  });

  it('should determine whether a collection exists', async () => {
    client.getCollections.mockResolvedValue({
      collections: [
        { name: 'astra_existing' },
        { name: 'astra_other' },
      ],
    });

    await expect(
      service.collectionExists('astra_existing'),
    ).resolves.toBe(true);

    await expect(
      service.collectionExists('astra_missing'),
    ).resolves.toBe(false);
  });

  it('should create a collection when ensureCollection does not find it', async () => {
    client.getCollections.mockResolvedValue({
      collections: [],
    });

    client.createCollection.mockResolvedValue(true);

    await expect(
      service.ensureCollection('astra_new', 768),
    ).resolves.toBe('created');

    expect(client.createCollection).toHaveBeenCalled();
  });

  it('should return existing when ensureCollection finds the collection', async () => {
    client.getCollections.mockResolvedValue({
      collections: [{ name: 'astra_existing' }],
    });
    client.getCollection.mockResolvedValue({
      config: { params: { vectors: { size: 768 } } },
    });

    await expect(
      service.ensureCollection('astra_existing', 768),
    ).resolves.toBe('existing');

    expect(client.createCollection).not.toHaveBeenCalled();
  });

  it('rejects a collection with an incompatible vector size', async () => {
    client.getCollections.mockResolvedValue({
      collections: [{ name: 'astra_existing' }],
    });
    client.getCollection.mockResolvedValue({
      config: { params: { vectors: { size: 54 } } },
    });

    await expect(
      service.ensureCollection('astra_existing', 55),
    ).rejects.toThrow('uses vector size 54, expected 55');
  });

  it('upserts normalized vectors with metadata payload', async () => {
    client.upsert.mockResolvedValue({ status: 'completed' });

    await service.upsertPoint(
      'astra_pattern_memory',
      '123e4567-e89b-52d3-a456-426614174000',
      [0, 0.5, 1],
      { symbol: 'RELIANCE', qualityValid: true },
    );

    expect(client.upsert).toHaveBeenCalledWith(
      'astra_pattern_memory',
      expect.objectContaining({
        wait: true,
        points: [
          expect.objectContaining({
            vector: [0, 0.5, 1],
          }),
        ],
      }),
    );
  });

  it('rejects malformed or non-normalized vectors', async () => {
    await expect(
      service.upsertPoint('astra_pattern_memory', 'point', [], {}),
    ).rejects.toThrow('Qdrant vectors');

    await expect(
      service.upsertPoint('astra_pattern_memory', 'point', [1.1], {}),
    ).rejects.toThrow('Qdrant vectors');
  });

  it('should reject invalid vector sizes', async () => {
    await expect(
      service.ensureCollection('astra_test', 0),
    ).rejects.toThrow(
      'Qdrant vector size must be a positive integer.',
    );

    await expect(
      service.ensureCollection('astra_test', -1),
    ).rejects.toThrow();

    await expect(
      service.ensureCollection('astra_test', 1.5),
    ).rejects.toThrow();
  });

  it('should report healthy when Qdrant responds', async () => {
    client.getCollections.mockResolvedValue({
      collections: [],
    });

    await expect(service.isHealthy()).resolves.toBe(true);
  });

  it('should report unhealthy when Qdrant fails', async () => {
    client.getCollections.mockRejectedValue(
      new Error('Qdrant unavailable'),
    );

    await expect(service.isHealthy()).resolves.toBe(false);
  });

  it('should warn during module initialization when Qdrant is unavailable', async () => {
    client.getCollections.mockRejectedValue(
      new Error('Qdrant unavailable'),
    );

    await service.onModuleInit();

    expect(logger.warn).toHaveBeenCalledWith(
      'Qdrant is unavailable; vector infrastructure is not ready.',
      'QdrantService',
    );
  });
});
