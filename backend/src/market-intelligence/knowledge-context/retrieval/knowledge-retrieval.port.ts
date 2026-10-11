import {
  KnowledgeContextRequest,
  KnowledgeRetrievalResult,
} from '../knowledge-context.types';

export const KNOWLEDGE_RETRIEVAL_PORT = Symbol('KNOWLEDGE_RETRIEVAL_PORT');

export interface KnowledgeRetrievalPort {
  retrieve(request: KnowledgeContextRequest): Promise<KnowledgeRetrievalResult>;
}

export const notConfiguredKnowledgeRetrievalPort: KnowledgeRetrievalPort = {
  retrieve: async () => ({
    status: 'NOT_CONFIGURED',
    items: [],
    note: 'Knowledge retrieval is not configured; only current upstream evidence was used.',
  }),
};
