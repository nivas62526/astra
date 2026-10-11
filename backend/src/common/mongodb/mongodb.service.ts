import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Collection, Db, Document, Filter, MongoClient } from 'mongodb';
import { AstraLoggerService } from '../logging/astra-logger.service';

@Injectable()
export class MongoDbService implements OnModuleInit, OnModuleDestroy {
  private readonly client: MongoClient;
  private db!: Db;

  constructor(
    private readonly configService: ConfigService,
    private readonly logger: AstraLoggerService,
  ) {
    this.client = new MongoClient(
      configService.getOrThrow<string>('mongodb.url'),
      {
        serverSelectionTimeoutMS: configService.getOrThrow<number>(
          'mongodb.serverSelectionTimeoutMs',
        ),
      },
    );
  }

  async onModuleInit(): Promise<void> {
    this.db = this.client.db(
      this.configService.getOrThrow<string>('mongodb.database'),
    );

    try {
      await this.client.connect();
      await this.db.command({ ping: 1 });
      await this.ensureFoundationIndexes();
    } catch (error) {
      this.logger.warn(
        `MongoDB is unavailable; document storage is not ready. ${this.errorMessage(error)}`,
        'MongoDbService',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.close();
  }

  getDb(): Db {
    return this.db;
  }

  getCollection<T extends Document>(name: string): Collection<T> {
    return this.db.collection<T>(name);
  }

  async insertOne(collection: string, document: Document) {
    return this.db.collection(collection).insertOne(document);
  }

  async findOne(collection: string, filter: Filter<Document>) {
    return this.db.collection(collection).findOne(filter);
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.db.command({ ping: 1 });
      return true;
    } catch {
      return false;
    }
  }

  private async ensureFoundationIndexes(): Promise<void> {
    await Promise.all([
      this.db
        .collection('raw_documents')
        .createIndex({ ueid: 1 }, { unique: true }),
      this.db.collection('raw_documents').createIndex({ createdAt: -1 }),
      this.db.collection('extracted_content').createIndex({ documentUeid: 1 }),
      this.db.collection('ai_artifacts').createIndex({ createdAt: -1 }),
    ]);
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown error.';
  }
}
