import { Module } from '@nestjs/common';

import { KnowledgeController } from './knowledge.controller';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeChunkingService } from './chunking/knowledge-chunking.service';
import { LocalEmbeddingService } from './embedding/local-embedding.service';

@Module({
  controllers: [KnowledgeController],
  providers: [
    KnowledgeService,
    KnowledgeChunkingService,
    LocalEmbeddingService,
  ],
  exports: [KnowledgeService, LocalEmbeddingService],
})
export class KnowledgeModule {}
