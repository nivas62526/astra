import { SituationClassifierService } from './classification/situation-classifier.service';
import { ContextBuilderService } from './context/context-builder.service';
import { EvidenceLinkerService } from './evidence/evidence-linker.service';
import {
  KnowledgeContextRequest,
  KnowledgeRetrievalResult,
} from './knowledge-context.types';
import { KnowledgeContextService } from './knowledge-context.service';
import { KnowledgeRetrievalPort } from './retrieval/knowledge-retrieval.port';

describe('KnowledgeContextService', () => {
  const base: Pick<KnowledgeContextRequest, 'instrument' | 'analysisAt'> = {
    instrument: {
      symbol: 'NIFTY',
      exchange: 'NSE',
      assetType: 'INDEX',
      currency: 'INR',
    },
    analysisAt: '2026-10-11T10:00:00.000Z',
  };
  const service = (retrieval?: KnowledgeRetrievalPort) =>
    new KnowledgeContextService(
      new ContextBuilderService(),
      new EvidenceLinkerService(),
      new SituationClassifierService(),
      retrieval ?? {
        retrieve: async (): Promise<KnowledgeRetrievalResult> => ({
          status: 'NOT_CONFIGURED',
          items: [],
          note: 'Knowledge retrieval is not configured.',
        }),
      },
    );
  const technical = (change = 2) =>
    ({
      version: 'TECHNICAL-INTELLIGENCE-1.0',
      analyzedAt: base.analysisAt,
      interval: '1D',
      priceTrend: { returns: { percentageChange: change } },
    }) as KnowledgeContextRequest['technicalIntelligence'];
  const news = (sentiments: readonly ('POSITIVE' | 'NEGATIVE')[]) =>
    ({
      availability: 'AVAILABLE',
      articles: sentiments.map((sentiment, index) => ({
        articleId: `news-${index}`,
        title: 'Earnings update',
        source: 'Publisher',
        url: `https://example.test/${index}`,
        publishedAt: base.analysisAt,
        retrievedAt: base.analysisAt,
        relevance: 'DIRECT',
        sentiment,
      })),
    }) as KnowledgeContextRequest['newsIntelligence'];
  const sector = (participationPercent: number) =>
    ({
      availability: 'AVAILABLE',
      analyzedAt: base.analysisAt,
      version: 'SECTOR-INTELLIGENCE-1.0',
      breadth: [{ sectorId: 'BANK', participationPercent }],
    }) as KnowledgeContextRequest['sectorIntelligence'];
  const availableStages = {
    fundamentalIntelligence: { availability: 'AVAILABLE' },
    macroIntelligence: { availability: 'AVAILABLE', evidence: [] },
    intermarketIntelligence: {
      availability: 'AVAILABLE',
      warnings: [],
      signals: [],
      analyzedAt: base.analysisAt,
    },
  } as unknown as Pick<
    KnowledgeContextRequest,
    'fundamentalIntelligence' | 'macroIntelligence' | 'intermarketIntelligence'
  >;

  it('S01: retains aligned bullish, broad-participation evidence without a trade recommendation', async () => {
    const result = await service().analyze({
      ...base,
      ...availableStages,
      technicalIntelligence: technical(),
      newsIntelligence: news(['POSITIVE']),
      sectorIntelligence: sector(80),
    });

    expect(result).toMatchObject({
      availability: 'AVAILABLE',
      situation: {
        direction: 'BULLISH',
        participation: 'BROAD',
        evidenceAlignment: 'ALIGNED',
      },
    });
    expect(result.evidence.map((item) => item.sourceStage)).toEqual(
      expect.arrayContaining([
        'TECHNICAL_INTELLIGENCE',
        'NEWS_INTELLIGENCE',
        'SECTOR_INTELLIGENCE',
      ]),
    );
    expect(result.evidence.every((item) => item.provenance.sourceId)).toBe(
      true,
    );
  });

  it('S02/S03: preserves bullish direction while flagging narrow participation and negative news', async () => {
    const result = await service().analyze({
      ...base,
      ...availableStages,
      technicalIntelligence: technical(2),
      newsIntelligence: news(['NEGATIVE']),
      sectorIntelligence: sector(20),
    });

    expect(result.situation).toMatchObject({
      direction: 'BULLISH',
      participation: 'NARROW',
      evidenceAlignment: 'CONFLICTING',
    });
    expect(
      result.relationships.some((item) => item.type === 'CONTRADICTS'),
    ).toBe(true);
    expect(result.warnings).toContain(
      'Conflicting evidence was preserved for downstream evaluation.',
    );
  });

  it('S05: keeps unavailable stages missing rather than inventing evidence', async () => {
    const result = await service().analyze({
      ...base,
      technicalIntelligence: technical(),
    });

    expect(result.availability).toBe('PARTIAL');
    expect(result.snapshot.missingStages).toEqual(
      expect.arrayContaining(['NEWS_INTELLIGENCE', 'FUNDAMENTAL_INTELLIGENCE']),
    );
    expect(
      result.evidence.some((item) => item.sourceStage === 'NEWS_INTELLIGENCE'),
    ).toBe(false);
  });

  it('S06: retains stale macro evidence with an explicit warning', async () => {
    const result = await service().analyze({
      ...base,
      ...availableStages,
      technicalIntelligence: technical(),
      sectorIntelligence: sector(80),
      macroIntelligence: {
        availability: 'AVAILABLE',
        evidence: [
          {
            indicatorId: 'cpi',
            observationDate: '2025-01-01T00:00:00.000Z',
            assessment: 'Reported inflation.',
            source: 'Official',
            freshness: 'STALE',
          },
        ],
      } as KnowledgeContextRequest['macroIntelligence'],
    });

    expect(result.availability).toBe('PARTIAL');
    expect(result.snapshot.staleStages).toContain('MACRO_INTELLIGENCE');
    expect(result.warnings).toContain(
      'MACRO_INTELLIGENCE contains stale or asynchronous evidence.',
    );
  });

  it('S07: marks shared-origin news as duplicate rather than independent corroboration', async () => {
    const duplicated = {
      ...news(['POSITIVE', 'POSITIVE']),
      articles: [
        {
          ...(news(['POSITIVE']).articles[0] as object),
          articleId: 'one',
          url: 'https://example.test/shared',
        },
        {
          ...(news(['POSITIVE']).articles[0] as object),
          articleId: 'two',
          url: 'https://example.test/shared',
        },
      ],
    } as KnowledgeContextRequest['newsIntelligence'];
    const result = await service().analyze({
      ...base,
      ...availableStages,
      technicalIntelligence: technical(),
      newsIntelligence: duplicated,
      sectorIntelligence: sector(80),
    });

    expect(
      result.relationships.some((item) => item.type === 'DUPLICATES'),
    ).toBe(true);
  });

  it('S08/S09: reduced-mode retrieval is explicit and retrieved history does not override current evidence', async () => {
    const retrieval: KnowledgeRetrievalPort = {
      retrieve: async () => ({
        status: 'AVAILABLE',
        items: [
          {
            id: 'history-1',
            sourceId: 'memory',
            timestamp: '2025-01-01T00:00:00.000Z',
            title: 'Historical bearish case',
            relevance: 0.8,
            metadata: {},
          },
        ],
        note: 'Historical context only.',
      }),
    };
    const result = await service(retrieval).analyze({
      ...base,
      ...availableStages,
      technicalIntelligence: technical(2),
      sectorIntelligence: sector(80),
    });

    expect(result.retrieval.status).toBe('AVAILABLE');
    expect(result.situation.direction).toBe('BULLISH');
    expect(result.retrieval.items).toHaveLength(1);
  });

  it('S10/S12: unknown mapping and no usable evidence leave direction unknown', async () => {
    const result = await service().analyze({
      ...base,
      newsIntelligence: {
        availability: 'AVAILABLE',
        articles: [],
      } as KnowledgeContextRequest['newsIntelligence'],
    });

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.situation.direction).toBe('UNKNOWN');
    expect(result.evidence).toEqual([]);
  });

  it('returns unavailable context for malformed analysis time', async () => {
    const result = await service().analyze({
      ...base,
      analysisAt: 'not-a-date',
    });

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.warnings).toContain('Analysis timestamp must be valid.');
  });
});
