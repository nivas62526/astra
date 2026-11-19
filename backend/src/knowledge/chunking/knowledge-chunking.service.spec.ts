import { KnowledgeChunkingService } from './knowledge-chunking.service';

describe('KnowledgeChunkingService', () => {
  const service = new KnowledgeChunkingService();

  it('splits long text into ordered, overlapping chunks', () => {
    const text = Array.from(
      { length: 60 },
      (_, index) => `Sentence ${index} contains project knowledge.`,
    ).join(' ');

    const chunks = service.chunk(text, 300, 50);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((chunk) => chunk.index)).toEqual(
      chunks.map((_, index) => index),
    );
    expect(chunks.every((chunk) => chunk.characterCount > 0)).toBe(true);
    expect(chunks.every((chunk) => chunk.tokenCount > 0)).toBe(true);
  });

  it('returns no chunks for blank content', () => {
    expect(service.chunk('   \n  ')).toEqual([]);
  });

  it('rejects invalid chunk settings', () => {
    expect(() => service.chunk('text', 50, 10)).toThrow();
    expect(() => service.chunk('text', 500, 500)).toThrow();
  });
});
