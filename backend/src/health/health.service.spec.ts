import { Test, TestingModule } from '@nestjs/testing';
import { MongoDbService } from '../common/mongodb/mongodb.service';
import { QdrantService } from '../common/qdrant/qdrant.service';
import { RedisService } from '../common/redis/redis.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let service: HealthService;
  let prisma: any;
  let mongo: any;
  let redis: any;
  let qdrant: any;

  beforeEach(async () => {
    prisma = { isHealthy: jest.fn() };
    mongo = { isHealthy: jest.fn() };
    redis = { isHealthy: jest.fn() };
    qdrant = { isHealthy: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: PrismaService, useValue: prisma },
        { provide: MongoDbService, useValue: mongo },
        { provide: RedisService, useValue: redis },
        { provide: QdrantService, useValue: qdrant },
      ],
    }).compile();

    service = module.get<HealthService>(HealthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('reports liveness correctly', () => {
    expect(service.getLiveness()).toEqual({
      status: 'alive',
      service: 'ASTRA AI Backend',
    });
  });

  it('reports ready when every dependency is healthy', async () => {
    prisma.isHealthy.mockResolvedValue(true);
    mongo.isHealthy.mockResolvedValue(true);
    redis.isHealthy.mockResolvedValue(true);
    qdrant.isHealthy.mockResolvedValue(true);

    await expect(service.getReadiness()).resolves.toEqual({
      status: 'ready',
      services: {
        postgres: 'up',
        mongodb: 'up',
        redis: 'up',
        qdrant: 'up',
      },
      service: 'ASTRA AI Backend',
    });
  });

  it('reports not_ready when any dependency is down', async () => {
    prisma.isHealthy.mockResolvedValue(true);
    mongo.isHealthy.mockResolvedValue(true);
    redis.isHealthy.mockResolvedValue(false);
    qdrant.isHealthy.mockResolvedValue(true);

    await expect(service.getReadiness()).resolves.toEqual({
      status: 'not_ready',
      services: {
        postgres: 'up',
        mongodb: 'up',
        redis: 'down',
        qdrant: 'up',
      },
      service: 'ASTRA AI Backend',
    });
  });

  it('checks all dependencies for readiness', async () => {
    prisma.isHealthy.mockResolvedValue(true);
    mongo.isHealthy.mockResolvedValue(false);
    redis.isHealthy.mockResolvedValue(false);
    qdrant.isHealthy.mockResolvedValue(true);

    await service.getReadiness();

    expect(prisma.isHealthy).toHaveBeenCalledTimes(1);
    expect(mongo.isHealthy).toHaveBeenCalledTimes(1);
    expect(redis.isHealthy).toHaveBeenCalledTimes(1);
    expect(qdrant.isHealthy).toHaveBeenCalledTimes(1);
  });
});
