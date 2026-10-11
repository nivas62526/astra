import { MarketInstrument } from '../domain/market.types';
import { NewsArticleInput } from './news-intelligence.types';
import { NewsIntelligenceService } from './news-intelligence.service';

describe('NewsIntelligenceService', () => {
  const service = new NewsIntelligenceService();
  const instrument: MarketInstrument = {
    symbol: 'TEST',
    exchange: 'NSE',
    assetType: 'EQUITY',
    currency: 'INR',
  };
  const article: NewsArticleInput = {
    id: 'article-1',
    title: 'Test company reports earnings',
    summary: 'The company reported profit growth and raised guidance.',
    source: 'Trusted Publisher',
    url: 'https://news.example.com/test-earnings',
    publishedAt: '2026-10-11T09:00:00.000Z',
    retrievedAt: '2026-10-11T10:00:00.000Z',
    instrumentSymbols: ['TEST'],
    language: 'en',
  };

  it.each([undefined, []] as const)(
    'returns UNAVAILABLE when article input is %p',
    (articles) => {
      const result = service.analyze(instrument, articles);

      expect(result.availability).toBe('UNAVAILABLE');
      expect(result.articles).toEqual([]);
      expect(result.counts.received).toBe(0);
    },
  );

  it('assesses a complete direct article with traceable evidence', () => {
    const result = service.analyze(instrument, [article]);

    expect(result.availability).toBe('AVAILABLE');
    expect(result.counts).toEqual({
      received: 1,
      valid: 1,
      duplicate: 0,
      rejected: 0,
    });
    expect(result.articles[0]).toMatchObject({
      articleId: 'article-1',
      relevance: 'DIRECT',
      relevanceScore: 100,
      sentiment: 'POSITIVE',
      potentialImpact: 'HIGH',
      method: 'DETERMINISTIC_METADATA_AND_KEYWORD_V1',
    });
    expect(result.articles[0].evidence).toContain(
      'Instrument metadata references TEST.',
    );
  });

  it('does not infer sentiment or impact from a headline-only article', () => {
    const result = service.analyze(instrument, [
      {
        ...article,
        summary: undefined,
        content: undefined,
      },
    ]);

    expect(result.availability).toBe('PARTIAL');
    expect(result.articles[0]).toMatchObject({
      relevance: 'DIRECT',
      sentiment: 'UNKNOWN',
      potentialImpact: 'UNKNOWN',
    });
  });

  it('rejects invalid timestamps transparently', () => {
    const result = service.analyze(instrument, [
      {
        ...article,
        publishedAt: 'not-a-date',
      },
    ]);

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.counts).toMatchObject({ valid: 0, rejected: 1 });
    expect(result.rejectedArticles[0].reason).toContain('timestamps');
  });

  it('detects duplicate identifiers and normalized URLs', () => {
    const result = service.analyze(instrument, [
      article,
      {
        ...article,
        id: 'article-2',
        url: 'https://NEWS.example.com/test-earnings?utm_source=feed',
      },
      {
        ...article,
        id: 'article-1',
        url: 'https://news.example.com/different-report',
      },
    ]);

    expect(result.availability).toBe('PARTIAL');
    expect(result.counts).toEqual({
      received: 3,
      valid: 1,
      duplicate: 2,
      rejected: 0,
    });
  });

  it('classifies sector and broader-market evidence without calling it direct', () => {
    const result = service.analyze(instrument, [
      {
        ...article,
        id: 'sector-article',
        instrumentSymbols: undefined,
        entities: ['SECTOR:BANKING'],
      },
      {
        ...article,
        id: 'market-article',
        instrumentSymbols: undefined,
        entities: undefined,
        url: 'https://news.example.com/market-inflation',
        summary: 'The market expects inflation data this week.',
      },
    ]);

    expect(result.articles.map((assessment) => assessment.relevance)).toEqual([
      'SECTOR',
      'MARKET',
    ]);
    expect(
      result.articles.map((assessment) => assessment.relevanceScore),
    ).toEqual([60, 30]);
  });

  it('represents conflicting reporting as MIXED rather than directional certainty', () => {
    const result = service.analyze(instrument, [
      {
        ...article,
        summary: 'Profit growth was offset by a regulatory lawsuit.',
      },
    ]);

    expect(result.articles[0]).toMatchObject({
      sentiment: 'MIXED',
      potentialImpact: 'HIGH',
    });
  });

  it('returns PARTIAL when usable evidence is mixed with rejected input', () => {
    const result = service.analyze(instrument, [
      article,
      {
        ...article,
        id: '',
      },
    ]);

    expect(result.availability).toBe('PARTIAL');
    expect(result.counts).toEqual({
      received: 2,
      valid: 1,
      duplicate: 0,
      rejected: 1,
    });
  });

  it('does not treat unrelated usable articles as instrument evidence', () => {
    const result = service.analyze(instrument, [
      {
        ...article,
        instrumentSymbols: undefined,
        entities: ['Unrelated Company'],
        summary: 'A local event was announced.',
      },
    ]);

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.articles[0]).toMatchObject({
      relevance: 'NONE',
      potentialImpact: 'UNKNOWN',
    });
  });
});
