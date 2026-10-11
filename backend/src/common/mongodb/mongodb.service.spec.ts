import { MongoDbService } from './mongodb.service';

describe('MongoDbService', () => {
  const configService = {
    getOrThrow: jest.fn((key: string) => {
      const values: Record<string, unknown> = {
        'mongodb.url': 'mongodb://localhost:27017',
        'mongodb.database': 'astra_test',
        'mongodb.serverSelectionTimeoutMs': 1000,
      };

      return values[key];
    }),
  };

  const logger = {
    warn: jest.fn(),
  };

  let service: MongoDbService;

  beforeEach(() => {
    jest.clearAllMocks();

    service = new MongoDbService(
      configService as any,
      logger as any,
    );
  });

  afterEach(async () => {
    await service.onModuleDestroy();
  });

  it('initializes the database handle during module initialization', async () => {
    const db = (service as any).client.db('astra_test');

    jest.spyOn((service as any).client, 'connect').mockResolvedValue(undefined);
    jest.spyOn(db, 'command').mockResolvedValue({ ok: 1 });
    jest.spyOn(db.collection('raw_documents'), 'createIndex')
      .mockResolvedValue('ueid_1');
    jest.spyOn(db.collection('extracted_content'), 'createIndex')
      .mockResolvedValue('documentUeid_1');
    jest.spyOn(db.collection('ai_artifacts'), 'createIndex')
      .mockResolvedValue('createdAt_1');

    await service.onModuleInit();

    expect(service.getDb()).toBeDefined();
  });

  it('returns a collection from the initialized database', async () => {
    const db = (service as any).client.db('astra_test');

    jest.spyOn((service as any).client, 'connect').mockResolvedValue(undefined);
    jest.spyOn(db, 'command').mockResolvedValue({ ok: 1 });
    jest.spyOn(db.collection('raw_documents'), 'createIndex')
      .mockResolvedValue('ueid_1');
    jest.spyOn(db.collection('extracted_content'), 'createIndex')
      .mockResolvedValue('documentUeid_1');
    jest.spyOn(db.collection('ai_artifacts'), 'createIndex')
      .mockResolvedValue('createdAt_1');

    await service.onModuleInit();

    const collection = service.getCollection('test_collection');

    expect(collection).toBeDefined();
    expect(collection.collectionName).toBe('test_collection');
  });

  it('reports unhealthy when MongoDB is unavailable', async () => {
    (service as any).db = {
      command: jest.fn().mockRejectedValue(
        new Error('Mongo unavailable'),
      ),
    };

    await expect(service.isHealthy()).resolves.toBe(false);
  });

  it('reports healthy when MongoDB ping succeeds', async () => {
    (service as any).db = {
      command: jest.fn().mockResolvedValue({ ok: 1 }),
    };

    await expect(service.isHealthy()).resolves.toBe(true);
  });
});
