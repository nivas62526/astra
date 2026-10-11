import { Module } from '@nestjs/common';
import { SituationClassifierService } from './classification/situation-classifier.service';
import { ContextBuilderService } from './context/context-builder.service';
import { EvidenceLinkerService } from './evidence/evidence-linker.service';
import { KnowledgeContextService } from './knowledge-context.service';
import {
  KNOWLEDGE_RETRIEVAL_PORT,
  notConfiguredKnowledgeRetrievalPort,
} from './retrieval/knowledge-retrieval.port';

@Module({
  providers: [
    ContextBuilderService,
    EvidenceLinkerService,
    SituationClassifierService,
    {
      provide: KNOWLEDGE_RETRIEVAL_PORT,
      useValue: notConfiguredKnowledgeRetrievalPort,
    },
    KnowledgeContextService,
  ],
  exports: [KnowledgeContextService, KNOWLEDGE_RETRIEVAL_PORT],
})
export class KnowledgeContextModule {}
