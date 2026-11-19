import { LocalEmbeddingService } from './local-embedding.service';

describe('LocalEmbeddingService', () => {
  const service = new LocalEmbeddingService();

  it('is deterministic and normalized', () => {
    const first = service.embed('ASTRA knowledge retrieval');
    const second = service.embed('ASTRA knowledge retrieval');

    expect(first).toEqual(second);
    expect(first).toHaveLength(256);

    const magnitude = Math.sqrt(
      first.reduce((sum, value) => sum + value * value, 0),
    );
    expect(magnitude).toBeCloseTo(1, 6);
  });

  it('produces different vectors for different content', () => {
    expect(service.embed('solar inverter maintenance')).not.toEqual(
      service.embed('option chain implied volatility'),
    );
  });

  it('returns a zero vector for content without indexable tokens', () => {
    expect(service.embed('a ! ?').every((value) => value === 0)).toBe(true);
  });
});
