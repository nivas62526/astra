import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggingModule } from './common/logging/logging.module';
import configuration from './config/configuration';
import databaseConfig from './config/database.config';
import redisConfig from './config/redis.config';
import mongoDbConfig from './config/mongodb.config';
import qdrantConfig from './config/qdrant.config';
import aiConfig from './config/ai.config';
import ttsConfig from './config/tts.config';
import securityConfig from './config/security.config';
import storageConfig from './config/storage.config';
import tradingConfig from './config/trading.config';
import { validateEnvironment } from './config/env.validation';
import { RequestContextModule } from './common/request-context/request-context.module';
import { ApiModule } from './common/api/api.module';
import { AuditModule } from './audit/audit.module';
import { IdentityModule } from './identity/identity.module';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { IdentityGuard } from './identity/identity.guard';
import { AuthorizationGuard } from './identity/authorization.guard';
import { StorageModule } from './storage/storage.module';
import { EventsModule } from './events/events.module';
import { QueueModule } from './queue/queue.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { ObservabilityModule } from './observability/observability.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { UeidModule } from './common/ueid/ueid.module';
import { ConversationModule } from './conversation/conversation.module';
import { MessageModule } from './message/message.module';
import { RedisModule } from './common/redis/redis.module';
import { MongoDbModule } from './common/mongodb/mongodb.module';
import { QdrantModule } from './common/qdrant/qdrant.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { PatternMemoryModule } from './market-intelligence/pattern-intelligence/memory/pattern-memory.module';
import { PatternDatasetModule } from './market-intelligence/pattern-intelligence/dataset/pattern-dataset.module';
import { OrchestrationModule } from './market-intelligence/pattern-intelligence/orchestration/orchestration.module';
import { MarketIntelligenceModule } from './market-intelligence/market-intelligence.module';
import { JarvisModule } from './jarvis/jarvis.module';
import { AutomationModule } from './automation/automation.module';
import { DevelopmentProvisioningModule } from './development/development-provisioning.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [
        configuration,
        databaseConfig,
        redisConfig,
        mongoDbConfig,
        qdrantConfig,
        aiConfig,
        ttsConfig,
        securityConfig,
        storageConfig,
        tradingConfig,
      ],
      validate: validateEnvironment,
      cache: true,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => [
        {
          ttl: configService.getOrThrow<number>('security.rateLimit.ttlMs'),
          limit: configService.getOrThrow<number>('security.rateLimit.limit'),
        },
      ],
    }),
    RequestContextModule,
    ApiModule,
    AuditModule,
    IdentityModule,
    StorageModule,
    EventsModule,
    QueueModule,
    SchedulerModule,
    ObservabilityModule,
    MongoDbModule,
    QdrantModule,
    RedisModule,
    LoggingModule,
    UeidModule,
    DatabaseModule,
    HealthModule,
    MessageModule,
    ConversationModule,
    KnowledgeModule,
    PatternMemoryModule,
    PatternDatasetModule,
    OrchestrationModule,
    MarketIntelligenceModule,
    JarvisModule,
    AutomationModule,
    DevelopmentProvisioningModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: IdentityGuard },
    { provide: APP_GUARD, useClass: AuthorizationGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}


