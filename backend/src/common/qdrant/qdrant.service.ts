import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QdrantClient } from '@qdrant/js-client-rest';
import { AstraLoggerService } from '../logging/astra-logger.service';

// ---------------------------------------------------------------------------
// Search types (added for 006I Historical Pattern Similarity Engine)
// ---------------------------------------------------------------------------

/** A typed Qdrant search result. Does not expose raw Qdrant internals. */
export interface QdrantSearchPoint {
  readonly id: string;
  readonly score: number;
  readonly payload: Record<string, string | number | boolean>;
}

export interface QdrantFieldCondition {
  readonly key: string;
  readonly match: { readonly value: string | number | boolean };
}

export interface QdrantSearchFilter {
  readonly must?: readonly QdrantFieldCondition[];
}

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
      timeout: configService.getOrThrow<number>('qdrant.requestTimeoutMs'),
      checkCompatibility: false,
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
      const details = await this.client.getCollection(collectionName);
      const configuredSize = this.extractVectorSize(details);

      if (configuredSize !== vectorSize) {
        throw new Error(
          `Qdrant collection '${collectionName}' uses vector size ${configuredSize}, expected ${vectorSize}.`,
        );
      }

      return 'existing';
    }

    try {
      await this.createCollection(collectionName, vectorSize);
      return 'created';
    } catch (error) {
      // Collection creation is safe under concurrent writers. A competing
      // process may have created the collection after our existence check.
      if (await this.collectionExists(collectionName)) {
        const details = await this.client.getCollection(collectionName);
        const configuredSize = this.extractVectorSize(details);

        if (configuredSize === vectorSize) {
          return 'existing';
        }
      }

      throw error;
    }
  }

  async upsertPoint(
    collectionName: string,
    pointId: string,
    vector: readonly number[],
    payload: Record<string, string | number | boolean>,
  ): Promise<void> {
    this.assertCollectionName(collectionName);

    if (
      vector.length === 0 ||
      vector.some(
        (value) =>
          !Number.isFinite(value) || value < 0 || value > 1,
      )
    ) {
      throw new Error(
        'Qdrant vectors must be non-empty finite values within [0, 1].',
      );
    }

    await this.client.upsert(collectionName, {
      wait: true,
      points: [
        {
          id: pointId,
          vector: [...vector],
          payload,
        },
      ],
    });
  }

  /**
   * Searches a Qdrant collection by vector similarity.
   *
   * Added for 006I Historical Pattern Similarity Engine.
   * Returns typed search results without exposing the raw Qdrant client.
   *
   * @param collectionName  Must follow the collection naming policy.
   * @param vector          Query vector (normalized [0, 1]).
   * @param limit           Maximum number of results to return.
   * @param filter          Optional Qdrant filter conditions.
   */
  async searchPoints(
    collectionName: string,
    vector: readonly number[],
    limit: number,
    filter?: QdrantSearchFilter,
  ): Promise<QdrantSearchPoint[]> {
    this.assertCollectionName(collectionName);

    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error('Qdrant search limit must be a positive integer.');
    }

    if (
      vector.length === 0 ||
      vector.some((v) => !Number.isFinite(v))
    ) {
      throw new Error('Qdrant search vector must be non-empty and contain only finite values.');
    }

    let raw: Array<{ id: string | number; score?: number; payload?: unknown }>;
    if (typeof (this.client as any).search === 'function') {
      raw = await (this.client as any).search(collectionName, {
        vector: [...vector],
        limit,
        with_payload: true,
        ...(filter ? { filter: this.toQdrantFilter(filter) } : {}),
      });
    } else {
      const response = await this.client.query(collectionName, {
        query: [...vector],
        limit,
        with_payload: true,
        ...(filter ? { filter: this.toQdrantFilter(filter) } : {}),
      });
      raw = (response.points ?? []) as Array<{ id: string | number; score?: number; payload?: unknown }>;
    }

    return raw.map((point) => ({
      id: String(point.id),
      score: typeof point.score === 'number' ? point.score : 0,
      payload: (point.payload ?? {}) as Record<string, string | number | boolean>,
    }));
  }

  /**
   * Deletes every point whose payload matches one field. Used to remove
   * superseded knowledge chunks without scanning the whole collection.
   */
  async deletePointsByPayload(
    collectionName: string,
    key: string,
    value: string | number | boolean,
  ): Promise<void> {
    this.assertCollectionName(collectionName);

    await this.client.delete(collectionName, {
      wait: true,
      filter: {
        must: [{ key, match: { value } }],
      },
    });
  }

  async isHealthy(): Promise<boolean> {    try {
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

  private extractVectorSize(details: unknown): number {
    const vectorConfig = (
      details as {
        config?: {
          params?: {
            vectors?: unknown;
          };
        };
      }
    ).config?.params?.vectors;

    const size = (
      vectorConfig as {
        size?: unknown;
      }
    )?.size;

    if (!Number.isInteger(size) || (size as number) < 1) {
      throw new Error(
        'Qdrant collection has an unsupported named or malformed vector configuration.',
      );
    }

    return size as number;
  }

  /** Converts a typed QdrantSearchFilter to the raw Qdrant filter shape. */
  private toQdrantFilter(
    filter: QdrantSearchFilter,
  ): Record<string, unknown> {
    return {
      must: (filter.must ?? []).map((condition) => ({
        key: condition.key,
        match: { value: condition.match.value },
      })),
    };
  }
}
