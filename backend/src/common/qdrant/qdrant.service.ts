import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QdrantClient } from '@qdrant/js-client-rest';
import { AstraLoggerService } from '../logging/astra-logger.service';

@Injectable()
export class QdrantService implements OnModuleInit, OnModuleDestroy {
  private readonly client: QdrantClient;
  private readonly collectionPrefix: string;

  constructor(
    configService: ConfigService,
    private readonly logger: AstraLoggerService,
  ) {
    this.client = new QdrantClient({
      url: configService.getOrThrow<string>('qdrant.url'),
      apiKey: configService.get<string>('qdrant.apiKey'),
    });
    this.collectionPrefix = configService.getOrThrow<string>(
      'qdrant.collectionPrefix',
    );
  }

  async onModuleInit(): Promise<void> {
    if (!(await this.isHealthy())) {
      this.logger.warn(
        'Qdrant is unavailable; vector infrastructure is not ready.',
        'QdrantService',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    // QdrantClient does not require an explicit disconnect.
  }

  getClient(): QdrantClient {
    return this.client;
  }

  async getCollections() {
    return this.client.getCollections();
  }

  async createCollection(collectionName: string, vectorSize: number) {
    this.assertCollectionName(collectionName);

    return this.client.createCollection(collectionName, {
      vectors: {
        size: vectorSize,
        distance: 'Cosine',
      },
    });
  }

  async deleteCollection(collectionName: string) {
    this.assertCollectionName(collectionName);
    return this.client.deleteCollection(collectionName);
  }

  async collectionExists(collectionName: string): Promise<boolean> {
    this.assertCollectionName(collectionName);
    const collections = await this.client.getCollections();

    return collections.collections.some(
      (collection) => collection.name === collectionName,
    );
  }

  async ensureCollection(
    collectionName: string,
    vectorSize: number,
  ): Promise<'created' | 'existing'> {
    if (!Number.isInteger(vectorSize) || vectorSize < 1) {
      throw new Error('Qdrant vector size must be a positive integer.');
    }

    if (await this.collectionExists(collectionName)) {
      return 'existing';
    }

    await this.createCollection(collectionName, vectorSize);
    return 'created';
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.client.getCollections();
      return true;
    } catch {
      return false;
    }
  }

  private assertCollectionName(collectionName: string): void {
    if (
      !collectionName.startsWith(this.collectionPrefix) ||
      !/^[a-z0-9_-]+$/.test(collectionName)
    ) {
      throw new Error(
        `Qdrant collection names must start with '${this.collectionPrefix}' and use lowercase letters, numbers, underscores, or hyphens.`,
      );
    }
  }
}
