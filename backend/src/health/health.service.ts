import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma/prisma.service';
import { MongoDbService } from '../common/mongodb/mongodb.service';
import { QdrantService } from '../common/qdrant/qdrant.service';
import { RedisService } from '../common/redis/redis.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mongo: MongoDbService,
    private readonly redis: RedisService,
    private readonly qdrant: QdrantService,
  ) {}

  getLiveness() {
    return {
      status: 'alive',
      service: 'ASTRA AI Backend',
    };
  }

  async getReadiness() {
    const [postgres, mongodb, redis, qdrant] = await Promise.all([
      this.prisma.isHealthy(),
      this.mongo.isHealthy(),
      this.redis.isHealthy(),
      this.qdrant.isHealthy(),
    ]);

    const services = {
      postgres: postgres ? 'up' : 'down',
      mongodb: mongodb ? 'up' : 'down',
      redis: redis ? 'up' : 'down',
      qdrant: qdrant ? 'up' : 'down',
    };

    return {
      status: Object.values(services).every((service) => service === 'up')
        ? 'ready'
        : 'not_ready',
      services,
      service: 'ASTRA AI Backend',
    };
  }
}
