import { Test, TestingModule } from '@nestjs/testing';
import { MongoDbService } from '../common/mongodb/mongodb.service';
import { QdrantService } from '../common/qdrant/qdrant.service';
import { RedisService } from '../common/redis/redis.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let service: HealthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: PrismaService, useValue: { isHealthy: jest.fn() } },
        { provide: MongoDbService, useValue: { isHealthy: jest.fn() } },
        { provide: RedisService, useValue: { isHealthy: jest.fn() } },
        { provide: QdrantService, useValue: { isHealthy: jest.fn() } },
      ],
    }).compile();

    service = module.get<HealthService>(HealthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('reports readiness only when every dependency is up', async () => {
    const readiness = await service.getReadiness();

    expect(readiness.status).toBe('not_ready');
  });
});
