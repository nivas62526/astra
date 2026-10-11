import { EvidenceFusionService } from './evidence-fusion.service';

describe('EvidenceFusionService', () => {
  const service = new EvidenceFusionService();
  const asOf = '2026-10-11T12:00:00.000Z';
  const request = (overrides: Record<string, unknown> = {}) => ({
    requestId: 'efe-test',
    asOf,
    regime: null,
    technical: null,
    fundamental: null,
    news: null,
    macro: null,
    intermarket: null,
    sector: null,
    knowledgeContext: null,
    historicalSimilarity: null,
    liquidityStructure: null,
    ...overrides,
  });
  const news = (articles: unknown[]) => ({
    availability: 'AVAILABLE',
    analyzedAt: asOf,
    articles,
    counts: {},
    rejectedArticles: [],
    notes: [],
  });
  const article = (id: string, sentiment: string, publishedAt = asOf) => ({
    articleId: id,
    title: id,
    source: 'fixture',
    url: null,
    publishedAt,
    retrievedAt: publishedAt,
    language: 'en',
    relevance: 'DIRECT',
    relevanceScore: 1,
    sentiment,
    potentialImpact: 'HIGH',
    evidence: [],
    method: 'DETERMINISTIC_METADATA_AND_KEYWORD_V1',
    limitation: null,
  });

  it('produces a deterministic bullish evidence balance without treating it as confidence', () => {
    const result = service.analyze(
      request({ news: news([article('bull', 'POSITIVE')]) }) as never,
    );

    expect(result).toMatchObject({
      status: 'DEGRADED',
      assessment: 'BULLISH_LEAN',
    });
    expect(result.directionalBalance).toBe(100);
    expect(result.evidenceTotals.bullish).toBeGreaterThan(0);
  });

  it('preserves strong opposing evidence as a conflict rather than silently averaging it away', () => {
    const result = service.analyze(
      request({
        news: news([article('bull', 'POSITIVE'), article('bear', 'NEGATIVE')]),
      }) as never,
    );

    expect(result.assessment).toBe('CONFLICTED');
    expect(result.directionalBalance).toBe(0);
    expect(result.unresolvedConflicts).toHaveLength(1);
    expect(result.evidenceTotals.bullish).toBeGreaterThan(0);
    expect(result.evidenceTotals.bearish).toBeGreaterThan(0);
  });

  it('deduplicates repeated source records and excludes evidence after the asOf cutoff', () => {
    const result = service.analyze(
      request({
        news: news([
          article('same', 'POSITIVE'),
          article('same', 'POSITIVE'),
          article('future', 'NEGATIVE', '2026-10-12T00:00:00.000Z'),
        ]),
      }) as never,
    );

    expect(result.evidence).toHaveLength(1);
    expect(result.directionalBalance).toBe(100);
    expect(result.excludedEvidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'news-same',
          reason: expect.stringContaining('duplicate'),
        }),
        expect.objectContaining({
          id: 'news-future',
          reason: expect.stringContaining('after the asOf cutoff'),
        }),
      ]),
    );
  });

  it('makes same-candle technical derivatives dependency-limited', () => {
    const result = service.analyze(
      request({
        regime: { trend: 'BULLISH', confidence: 100 },
        technical: {
          analyzedAt: asOf,
          interval: '1D',
          marketStructure: { bias: 'BULLISH', confidence: 100 },
          momentum: { rsi: { direction: 'BULLISH' } },
        },
        liquidityStructure: {
          structureSummary: { bias: 'BULLISH' },
          provenance: { asOf, interval: '1D' },
        },
      }) as never,
    );

    expect(result.evidence).toHaveLength(1);
    expect(
      result.excludedEvidence.filter((item) =>
        item.reason.includes('same underlying evidence'),
      ),
    ).toHaveLength(3);
    expect(result.directionalBalance).toBe(100);
  });

  it('keeps fusion output invariant when input order changes or future evidence is appended', () => {
    const current = [article('bull', 'POSITIVE'), article('bear', 'NEGATIVE')];
    const baseline = service.analyze(request({ news: news(current) }) as never);
    const replay = service.analyze(
      request({
        news: news([
          article('future', 'POSITIVE', '2026-10-12T00:00:00.000Z'),
          ...[...current].reverse(),
        ]),
      }) as never,
    );

    expect(replay.assessment).toBe(baseline.assessment);
    expect(replay.directionalBalance).toBe(baseline.directionalBalance);
    expect(replay.evidenceTotals).toEqual(baseline.evidenceTotals);
    expect(replay.evidence).toEqual(baseline.evidence);
    expect(replay.provenance.sourceReferences).toEqual(
      baseline.provenance.sourceReferences,
    );
    expect(replay.excludedEvidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'news-future',
          reason: expect.stringContaining('after the asOf cutoff'),
        }),
      ]),
    );
  });

  it('fails closed for an invalid cutoff', () => {
    const result = service.analyze(request({ asOf: 'not-a-date' }) as never);

    expect(result).toMatchObject({
      status: 'FAILED',
      assessment: 'INSUFFICIENT_EVIDENCE',
      directionalBalance: null,
    });
  });
});
