import { EvidenceLinkerService } from './evidence-linker.service';
import { ContextEvidence } from '../knowledge-context.types';

describe('EvidenceLinkerService', () => {
  const evidence = (
    id: string,
    polarity: ContextEvidence['polarity'],
    sourceId: string,
  ): ContextEvidence => ({
    id,
    polarity,
    sourceStage: 'NEWS_INTELLIGENCE',
    timestamp: '2026-10-11T00:00:00.000Z',
    subject: 'NIFTY',
    relevance: 'DIRECT',
    summary: id,
    provenance: { sourceId, source: 'test' },
    freshness: 'CURRENT',
  });

  it('links supporting, conflicting, and shared-origin evidence deterministically', () => {
    const relationships = new EvidenceLinkerService().link([
      evidence('one', 'SUPPORTING', 'one'),
      evidence('two', 'CONFLICTING', 'two'),
      evidence('three', 'SUPPORTING', 'one'),
    ]);

    expect(relationships.map((item) => item.type)).toEqual(
      expect.arrayContaining(['CONTRADICTS', 'DUPLICATES']),
    );
  });
});
