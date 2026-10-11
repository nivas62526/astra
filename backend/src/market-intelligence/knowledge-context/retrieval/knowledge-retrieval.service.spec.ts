import { notConfiguredKnowledgeRetrievalPort } from './knowledge-retrieval.port';

describe('notConfiguredKnowledgeRetrievalPort', () => {
  it('reports that retrieval is not configured without inventing knowledge', async () => {
    await expect(
      notConfiguredKnowledgeRetrievalPort.retrieve({} as never),
    ).resolves.toMatchObject({ status: 'NOT_CONFIGURED', items: [] });
  });
});
