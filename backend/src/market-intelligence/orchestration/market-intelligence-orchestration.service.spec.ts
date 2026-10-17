import { MarketDataAdapterRegistry } from '../adapters/market-data-adapter.registry';
import { MarketDataAdapter } from '../adapters/market-data.adapter';
import { MarketSnapshot } from '../domain/market.types';
import { MarketDataQualityService } from '../data-quality/data-quality.service';
import { MarketRegimeDetectionService } from '../market-regime/market-regime-detection.service';
import { MarketDataNormalizationService } from '../normalization/market-normalization.service';
import { MarketIntelligenceOrchestrationService } from './market-intelligence-orchestration.service';
import { TechnicalIntelligenceService } from '../technical/orchestration/technical-intelligence.service';
import { PriceTrendService } from '../technical/price/price-trend.service';
import { MomentumService } from '../technical/momentum/momentum.service';
import { VolatilityService } from '../technical/volatility/volatility.service';
import { VolumeService } from '../technical/volume/volume.service';
import { SupportResistanceService } from '../technical/support-resistance/support-resistance.service';
import { MarketStructureService } from '../technical/market-structure/market-structure.service';
import { FibonacciSwingService } from '../technical/fibonacci/swing/fibonacci-swing.service';
import { CandlestickService } from '../technical/candlestick/candlestick.service';
import { ChartPatternService } from '../technical/chart-pattern/chart-pattern.service';
import { FundamentalIntelligenceService } from '../fundamental/fundamental-intelligence.service';
import { FundamentalFinancialData } from '../fundamental/fundamental-intelligence.types';
import { NewsIntelligenceService } from '../news-intelligence/news-intelligence.service';
import { NewsArticleInput } from '../news-intelligence/news-intelligence.types';
import { MacroIntelligenceService } from '../macro-intelligence/macro-intelligence.service';
import { MacroDataInput } from '../macro-intelligence/macro-intelligence.types';
import { IntermarketIntelligenceService } from '../intermarket-intelligence/intermarket-intelligence.service';
import { IntermarketRelationshipInput } from '../intermarket-intelligence/intermarket-intelligence.types';
import { SectorIntelligenceService } from '../sector-intelligence/sector-intelligence.service';
import { SectorAnalysisInput } from '../sector-intelligence/sector-intelligence.types';
import { KnowledgeContextService } from '../knowledge-context/knowledge-context.service';
import { ContextBuilderService } from '../knowledge-context/context/context-builder.service';
import { EvidenceLinkerService } from '../knowledge-context/evidence/evidence-linker.service';
import { SituationClassifierService } from '../knowledge-context/classification/situation-classifier.service';
import { notConfiguredKnowledgeRetrievalPort } from '../knowledge-context/retrieval/knowledge-retrieval.port';
import { HistoricalSimilarityIntelligenceService } from '../historical-similarity/historical-similarity.service';
import { createPatternObservationFixture } from '../pattern-intelligence/memory/pattern-memory.fixture';
import { LiquidityStructureService } from '../liquidity-structure/liquidity-structure.service';
import { SwingStructureService } from '../liquidity-structure/algorithms/swing-structure.service';
import { StructureEventService } from '../liquidity-structure/algorithms/structure-event.service';
import { LiquidityZoneService } from '../liquidity-structure/algorithms/liquidity-zone.service';
import { BreakoutSweepService } from '../liquidity-structure/algorithms/breakout-sweep.service';
import { EvidenceFusionService } from '../evidence-fusion/evidence-fusion.service';
import { RiskIntelligenceService } from '../risk-intelligence/risk-intelligence.service';
import { ScenarioIntelligenceService } from '../scenario-intelligence/scenario-intelligence.service';
import { ConfidenceCalibrationService } from '../confidence-calibration/confidence-calibration.service';
import { ExplanationService } from '../explanation/explanation.service';
import { MarketReportService } from '../reporting/market-report.service';

const createKnowledgeContextService = () =>
  new KnowledgeContextService(
    new ContextBuilderService(),
    new EvidenceLinkerService(),
    new SituationClassifierService(),
    notConfiguredKnowledgeRetrievalPort,
  );

const createHistoricalSimilarityService = () =>
  ({
    analyze: jest.fn().mockImplementation(async (request) => ({
      version: 'HISTORICAL-SIMILARITY-INTELLIGENCE-1.0',
      analyzedAt: '2026-10-11T10:00:00.000Z',
      availability: request.input?.snapshot ? 'AVAILABLE' : 'UNAVAILABLE',
      sourceResult: {
        status: request.input?.snapshot ? 'SUCCESS' : 'REJECTED',
        success: Boolean(request.input?.snapshot),
        similarityId: request.input?.snapshot ? 'similarity-1' : 'NOT_RUN',
        provenance: null,
      },
      matches: [],
      excludedCandidates: request.input?.snapshot
        ? []
        : [
            {
              candidateId: null,
              code: 'CURRENT_SNAPSHOT_MISSING',
              reason: 'A current pattern observation is required.',
            },
          ],
      warnings: request.input?.snapshot
        ? []
        : ['A current pattern observation is required.'],
    })),
  }) as unknown as HistoricalSimilarityIntelligenceService;

const createLiquidityStructureService = () => {
  const technical = new TechnicalIntelligenceService(
    new PriceTrendService(),
    new MomentumService(),
    new VolatilityService(),
    new VolumeService(),
    new SupportResistanceService(),
    new MarketStructureService(new FibonacciSwingService()),
    new CandlestickService(),
    new ChartPatternService(),
  );
  return new LiquidityStructureService(
    technical,
    new SwingStructureService(new FibonacciSwingService()),
    new StructureEventService(),
    new LiquidityZoneService(),
    new BreakoutSweepService(),
  );
};

const createEvidenceFusionService = () => new EvidenceFusionService();

const createRiskIntelligenceService = () => new RiskIntelligenceService();

describe('MarketIntelligenceOrchestrationService', () => {
  let registry: MarketDataAdapterRegistry;
  let service: MarketIntelligenceOrchestrationService;

  const snapshot: MarketSnapshot = {
    instrument: {
      symbol: 'TEST',
      exchange: 'NSE',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    source: 'test-provider',
    fetchedAt: '2026-10-09T10:00:00.000Z',
    candles: [
      {
        timestamp: '2026-10-08T10:00:00.000Z',
        open: 100,
        high: 105,
        low: 99,
        close: 103,
        volume: 1000,
      },
      {
        timestamp: '2026-10-09T10:00:00.000Z',
        open: 103,
        high: 108,
        low: 102,
        close: 106,
        volume: 1200,
      },
    ],
  };

  const completeFundamentalData: FundamentalFinancialData = {
    source: 'test-financials',
    reportingPeriod: 'FY2026',
    currency: 'INR',
    revenue: 1_000,
    operatingIncome: 200,
    netIncome: 150,
    totalAssets: 2_000,
    totalEquity: 1_000,
    totalDebt: 400,
    currentAssets: 600,
    currentLiabilities: 300,
    sharesOutstanding: 10,
  };

  const completeNewsArticles: readonly NewsArticleInput[] = [
    {
      id: 'test-news-1',
      title: 'Test company earnings update',
      summary: 'The company reported profit growth and raised guidance.',
      source: 'test-news-provider',
      url: 'https://news.example.com/test-earnings',
      publishedAt: '2026-10-09T09:00:00.000Z',
      retrievedAt: '2026-10-09T10:00:00.000Z',
      instrumentSymbols: ['TEST'],
    },
  ];

  const completeMacroData: MacroDataInput = {
    country: 'IN',
    asOf: '2026-10-09T10:00:00.000Z',
    indicators: [
      {
        id: 'cpi',
        name: 'CPI',
        category: 'INFLATION',
        value: 4.5,
        unit: '%',
        observationDate: '2026-09-01T00:00:00.000Z',
        publishedAt: '2026-10-01T00:00:00.000Z',
        source: 'official-statistics',
      },
      {
        id: 'policy-rate',
        name: 'Policy Rate',
        category: 'INTEREST_RATE',
        value: 6.25,
        unit: '%',
        observationDate: '2026-09-01T00:00:00.000Z',
        publishedAt: '2026-10-01T00:00:00.000Z',
        source: 'central-bank',
      },
      {
        id: 'gdp',
        name: 'GDP Growth',
        category: 'GROWTH',
        value: 6.4,
        unit: '%',
        observationDate: '2026-09-01T00:00:00.000Z',
        publishedAt: '2026-10-01T00:00:00.000Z',
        source: 'official-statistics',
      },
      {
        id: 'employment',
        name: 'Employment Rate',
        category: 'EMPLOYMENT',
        value: 95,
        unit: '%',
        observationDate: '2026-09-01T00:00:00.000Z',
        publishedAt: '2026-10-01T00:00:00.000Z',
        source: 'official-statistics',
      },
    ],
  };

  const completeIntermarketData: IntermarketRelationshipInput = {
    target: {
      symbol: 'TEST',
      assetClass: 'EQUITY',
      market: 'NSE',
      currency: 'INR',
    },
    related: [
      {
        symbol: 'USDINR',
        assetClass: 'CURRENCY',
        market: 'FX',
        currency: 'INR',
      },
    ],
    targetObservations: [100, 110, 99, 108.9].map((close, index) => ({
      timestamp: `2026-10-0${index + 1}T00:00:00.000Z`,
      close,
      source: 'market-data',
    })),
    relatedObservations: {
      USDINR: [100, 110, 99, 108.9].map((close, index) => ({
        timestamp: `2026-10-0${index + 1}T00:00:00.000Z`,
        close,
        source: 'market-data',
      })),
    },
  };

  const completeSectorData: SectorAnalysisInput = {
    benchmark: {
      symbol: 'NIFTY',
      sectorId: 'BENCHMARK',
      assetClass: 'INDEX',
      market: 'NSE',
      currency: 'INR',
    },
    benchmarkObservations: [100, 110].map((close, index) => ({
      timestamp: `2026-10-0${index + 1}T00:00:00.000Z`,
      close,
      source: 'market-data',
    })),
    sectors: [
      {
        id: 'BANK',
        constituents: [
          {
            symbol: 'BANKA',
            sectorId: 'BANK',
            assetClass: 'EQUITY',
            market: 'NSE',
            currency: 'INR',
          },
          {
            symbol: 'BANKB',
            sectorId: 'BANK',
            assetClass: 'EQUITY',
            market: 'NSE',
            currency: 'INR',
          },
        ],
      },
    ],
    constituentObservations: {
      BANKA: [100, 120].map((close, index) => ({
        timestamp: `2026-10-0${index + 1}T00:00:00.000Z`,
        close,
        source: 'market-data',
      })),
      BANKB: [100, 110].map((close, index) => ({
        timestamp: `2026-10-0${index + 1}T00:00:00.000Z`,
        close,
        source: 'market-data',
      })),
    },
  };

  const completeHistoricalSimilarity = {
    snapshot: createPatternObservationFixture({
      identity: {
        symbol: 'TEST',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
        timeframe: '1D',
        timestamp: '2026-10-09T10:00:00.000Z',
        source: 'test-provider',
      } as never,
    }),
  };

  beforeEach(() => {
    registry = new MarketDataAdapterRegistry();

    service = new MarketIntelligenceOrchestrationService(
      registry,
      new MarketDataQualityService(),
      new MarketDataNormalizationService(),
      new MarketRegimeDetectionService(),
      new TechnicalIntelligenceService(
        new PriceTrendService(),
        new MomentumService(),
        new VolatilityService(),
        new VolumeService(),
        new SupportResistanceService(),
        new MarketStructureService(new FibonacciSwingService()),
        new CandlestickService(),
        new ChartPatternService(),
      ),
      new FundamentalIntelligenceService(),
      new NewsIntelligenceService(),
      new MacroIntelligenceService(),
      new IntermarketIntelligenceService(),
      new SectorIntelligenceService(),
      createKnowledgeContextService(),
      createHistoricalSimilarityService(),
      createLiquidityStructureService(),
      createEvidenceFusionService(),
      createRiskIntelligenceService(),
      new ScenarioIntelligenceService(),
      new ConfidenceCalibrationService(),
      new ExplanationService(),
      new MarketReportService(),
    );
  });

  it('returns FAILED when no adapter is registered', async () => {
    const result = await service.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
    });

    expect(result.status).toBe('FAILED');
    expect(result.snapshot).toBeNull();
    expect(result.stages[0].stage).toBe('DATA_ACQUISITION');
    expect(result.stages[0].status).toBe('FAILED');
  });

  it('runs all twenty MIS stages and retains Stage 14–20 limitations', async () => {
    const adapter: MarketDataAdapter = {
      providerName: 'test-provider',
      supports: (instrument) => instrument.symbol === 'TEST',
      getMarketSnapshot: async () => snapshot,
    };

    registry.register(adapter);

    const result = await service.execute({
      requestId: 'test-request-1',
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
      fundamentalData: completeFundamentalData,
      newsArticles: completeNewsArticles,
      macroData: completeMacroData,
      intermarketData: completeIntermarketData,
      sectorData: completeSectorData,
      historicalSimilarity: completeHistoricalSimilarity,
    });

    expect(result.status).toBe('DEGRADED');
    expect(result.requestId).toBe('test-request-1');
    expect(result.snapshot?.candles).toHaveLength(2);
    expect(result.normalizedDataQuality?.valid).toBe(true);
    expect(result.marketRegime).not.toBeNull();
    expect(result.technicalIntelligence).not.toBeNull();
    expect(result.technicalIntelligence?.version).toBe(
      'TECHNICAL-INTELLIGENCE-1.0',
    );
    expect(result.fundamentalIntelligence?.availability).toBe('AVAILABLE');
    expect(result.fundamentalIntelligence?.ratios.netProfitMarginPercent).toBe(
      15,
    );
    expect(result.newsIntelligence?.availability).toBe('AVAILABLE');
    expect(result.newsIntelligence?.articles[0].relevance).toBe('DIRECT');
    expect(result.macroIntelligence?.availability).toBe('AVAILABLE');
    expect(result.macroIntelligence?.evidence).toHaveLength(4);
    expect(result.intermarketIntelligence?.availability).toBe('AVAILABLE');
    expect(result.intermarketIntelligence?.relationships[0].coefficient).toBe(
      1,
    );
    expect(result.sectorIntelligence?.availability).toBe('AVAILABLE');
    expect(result.sectorIntelligence?.performances[0].returnPercent).toBe(15);
    expect(result.knowledgeContext?.availability).toBe('AVAILABLE');
    expect(result.knowledgeContext?.situation.direction).toBe('BULLISH');
    expect(result.historicalSimilarity?.availability).toBe('AVAILABLE');
    expect(result.liquidityStructure?.status).toBe('DEGRADED');
    expect(result.evidenceFusion?.status).toBe('DEGRADED');
    expect(result.riskIntelligence?.completeness).toBe('DEGRADED');
    expect(result.stages.map((stage) => stage.stage)).toEqual([
      'DATA_ACQUISITION',
      'INITIAL_DATA_QUALITY',
      'NORMALIZATION',
      'NORMALIZED_DATA_QUALITY',
      'MARKET_REGIME',
      'TECHNICAL_INTELLIGENCE',
      'FUNDAMENTAL_INTELLIGENCE',
      'NEWS_INTELLIGENCE',
      'MACRO_INTELLIGENCE',
      'INTERMARKET_INTELLIGENCE',
      'SECTOR_INTELLIGENCE',
      'KNOWLEDGE_CONTEXT',
      'HISTORICAL_SIMILARITY',
      'LIQUIDITY_STRUCTURE',
      'EVIDENCE_FUSION',
      'RISK_INTELLIGENCE',
      'SCENARIO_INTELLIGENCE',
      'CONFIDENCE_CALIBRATION',
      'EXPLANATION',
      'MARKET_REPORT',
    ]);
    expect(
      result.stages.slice(0, 13).every((stage) => stage.status === 'SUCCESS'),
    ).toBe(true);
    expect(
      result.stages.find((stage) => stage.stage === 'LIQUIDITY_STRUCTURE'),
    ).toMatchObject({ status: 'DEGRADED' });
    expect(
      result.stages.find((stage) => stage.stage === 'EVIDENCE_FUSION'),
    ).toMatchObject({ status: 'DEGRADED' });
    expect(
      result.stages.find((stage) => stage.stage === 'RISK_INTELLIGENCE'),
    ).toMatchObject({ status: 'DEGRADED' });
    expect(
      result.stages.find((stage) => stage.stage === 'SCENARIO_INTELLIGENCE'),
    ).toMatchObject({ status: 'DEGRADED' });
    expect(result.confidenceCalibration?.calibrationStatus).toBe(
      'NOT_CALIBRATED',
    );
    expect(result.explanation?.mode).toBe('DETERMINISTIC_FALLBACK');
    expect(result.marketReport?.status).toBe('DEGRADED');
  });

  it('degrades Stage 13 when no validated current pattern snapshot is supplied', async () => {
    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await service.execute({
      query: { instrument: snapshot.instrument, interval: snapshot.interval },
      fundamentalData: completeFundamentalData,
      newsArticles: completeNewsArticles,
      macroData: completeMacroData,
      intermarketData: completeIntermarketData,
      sectorData: completeSectorData,
    });

    expect(result.status).toBe('DEGRADED');
    expect(result.knowledgeContext?.availability).toBe('AVAILABLE');
    expect(result.historicalSimilarity).toMatchObject({
      availability: 'UNAVAILABLE',
      excludedCandidates: [
        expect.objectContaining({ code: 'CURRENT_SNAPSHOT_MISSING' }),
      ],
    });
    expect(
      result.stages.find((stage) => stage.stage === 'HISTORICAL_SIMILARITY'),
    ).toMatchObject({
      stage: 'HISTORICAL_SIMILARITY',
      status: 'DEGRADED',
    });
  });

  it('degrades gracefully when financial data is not supplied', async () => {
    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await service.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
    });

    expect(result.status).toBe('DEGRADED');
    expect(result.fundamentalIntelligence?.availability).toBe('UNAVAILABLE');
    expect(
      result.stages.find((stage) => stage.stage === 'FUNDAMENTAL_INTELLIGENCE'),
    ).toMatchObject({
      stage: 'FUNDAMENTAL_INTELLIGENCE',
      status: 'DEGRADED',
    });
  });

  it('degrades only the news stage when no news evidence is supplied', async () => {
    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await service.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
      fundamentalData: completeFundamentalData,
      macroData: completeMacroData,
    });

    expect(result.status).toBe('DEGRADED');
    expect(result.fundamentalIntelligence?.availability).toBe('AVAILABLE');
    expect(result.newsIntelligence?.availability).toBe('UNAVAILABLE');
    expect(
      result.stages.find((stage) => stage.stage === 'NEWS_INTELLIGENCE'),
    ).toMatchObject({
      stage: 'NEWS_INTELLIGENCE',
      status: 'DEGRADED',
    });
  });

  it('rejects invalid prices before normalization and regime analysis', async () => {
    const invalidSnapshot: MarketSnapshot = {
      ...snapshot,
      candles: [
        {
          ...snapshot.candles[0],
          close: -1,
        },
      ],
    };

    registry.register({
      providerName: 'invalid-provider',
      supports: () => true,
      getMarketSnapshot: async () => invalidSnapshot,
    });

    const result = await service.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
    });

    expect(result.status).toBe('FAILED');
    expect(result.marketRegime).toBeNull();
    expect(result.stages[result.stages.length - 1].stage).toBe(
      'INITIAL_DATA_QUALITY',
    );
    expect(result.stages[result.stages.length - 1].status).toBe('FAILED');
  });

  it('fails the MIS result when fundamental analysis unexpectedly throws', async () => {
    const throwingService = new MarketIntelligenceOrchestrationService(
      registry,
      new MarketDataQualityService(),
      new MarketDataNormalizationService(),
      new MarketRegimeDetectionService(),
      new TechnicalIntelligenceService(
        new PriceTrendService(),
        new MomentumService(),
        new VolatilityService(),
        new VolumeService(),
        new SupportResistanceService(),
        new MarketStructureService(new FibonacciSwingService()),
        new CandlestickService(),
        new ChartPatternService(),
      ),
      {
        analyze: () => {
          throw new Error('financial provider unavailable');
        },
      } as FundamentalIntelligenceService,
      new NewsIntelligenceService(),
      new MacroIntelligenceService(),
      new IntermarketIntelligenceService(),
      new SectorIntelligenceService(),
      createKnowledgeContextService(),
      createHistoricalSimilarityService(),
      createLiquidityStructureService(),
      createEvidenceFusionService(),
      createRiskIntelligenceService(),
    );

    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await throwingService.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
      fundamentalData: completeFundamentalData,
    });

    expect(result.status).toBe('FAILED');
    expect(result.stages.at(-1)).toMatchObject({
      stage: 'FUNDAMENTAL_INTELLIGENCE',
      status: 'FAILED',
    });
    expect(result.errors).toContain(
      'Fundamental intelligence analysis failed: financial provider unavailable',
    );
  });

  it('fails the MIS result when news analysis unexpectedly throws', async () => {
    const throwingService = new MarketIntelligenceOrchestrationService(
      registry,
      new MarketDataQualityService(),
      new MarketDataNormalizationService(),
      new MarketRegimeDetectionService(),
      new TechnicalIntelligenceService(
        new PriceTrendService(),
        new MomentumService(),
        new VolatilityService(),
        new VolumeService(),
        new SupportResistanceService(),
        new MarketStructureService(new FibonacciSwingService()),
        new CandlestickService(),
        new ChartPatternService(),
      ),
      new FundamentalIntelligenceService(),
      {
        analyze: () => {
          throw new Error('news source unavailable');
        },
      } as NewsIntelligenceService,
      new MacroIntelligenceService(),
      new IntermarketIntelligenceService(),
      new SectorIntelligenceService(),
      createKnowledgeContextService(),
      createHistoricalSimilarityService(),
      createLiquidityStructureService(),
      createEvidenceFusionService(),
      createRiskIntelligenceService(),
    );

    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await throwingService.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
      fundamentalData: completeFundamentalData,
      newsArticles: completeNewsArticles,
    });

    expect(result.status).toBe('FAILED');
    expect(result.stages.at(-1)).toMatchObject({
      stage: 'NEWS_INTELLIGENCE',
      status: 'FAILED',
    });
    expect(result.errors).toContain(
      'News intelligence analysis failed: news source unavailable',
    );
  });

  it('fails the MIS result when macro analysis unexpectedly throws', async () => {
    const throwingService = new MarketIntelligenceOrchestrationService(
      registry,
      new MarketDataQualityService(),
      new MarketDataNormalizationService(),
      new MarketRegimeDetectionService(),
      new TechnicalIntelligenceService(
        new PriceTrendService(),
        new MomentumService(),
        new VolatilityService(),
        new VolumeService(),
        new SupportResistanceService(),
        new MarketStructureService(new FibonacciSwingService()),
        new CandlestickService(),
        new ChartPatternService(),
      ),
      new FundamentalIntelligenceService(),
      new NewsIntelligenceService(),
      {
        analyze: () => {
          throw new Error('macro source unavailable');
        },
      } as MacroIntelligenceService,
      new IntermarketIntelligenceService(),
      new SectorIntelligenceService(),
      createKnowledgeContextService(),
      createHistoricalSimilarityService(),
      createLiquidityStructureService(),
      createEvidenceFusionService(),
      createRiskIntelligenceService(),
    );

    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await throwingService.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
      fundamentalData: completeFundamentalData,
      newsArticles: completeNewsArticles,
      macroData: completeMacroData,
    });

    expect(result.status).toBe('FAILED');
    expect(result.stages.at(-1)).toMatchObject({
      stage: 'MACRO_INTELLIGENCE',
      status: 'FAILED',
    });
    expect(result.errors).toContain(
      'Macro intelligence analysis failed: macro source unavailable',
    );
  });

  it('fails the MIS result when intermarket analysis unexpectedly throws', async () => {
    const throwingService = new MarketIntelligenceOrchestrationService(
      registry,
      new MarketDataQualityService(),
      new MarketDataNormalizationService(),
      new MarketRegimeDetectionService(),
      new TechnicalIntelligenceService(
        new PriceTrendService(),
        new MomentumService(),
        new VolatilityService(),
        new VolumeService(),
        new SupportResistanceService(),
        new MarketStructureService(new FibonacciSwingService()),
        new CandlestickService(),
        new ChartPatternService(),
      ),
      new FundamentalIntelligenceService(),
      new NewsIntelligenceService(),
      new MacroIntelligenceService(),
      {
        analyze: () => {
          throw new Error('cross-market source unavailable');
        },
      } as IntermarketIntelligenceService,
      new SectorIntelligenceService(),
      createKnowledgeContextService(),
      createHistoricalSimilarityService(),
      createLiquidityStructureService(),
      createEvidenceFusionService(),
      createRiskIntelligenceService(),
    );

    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await throwingService.execute({
      query: {
        instrument: snapshot.instrument,
        interval: snapshot.interval,
      },
      fundamentalData: completeFundamentalData,
      newsArticles: completeNewsArticles,
      macroData: completeMacroData,
      intermarketData: completeIntermarketData,
    });

    expect(result.status).toBe('FAILED');
    expect(result.stages.at(-1)).toMatchObject({
      stage: 'INTERMARKET_INTELLIGENCE',
      status: 'FAILED',
    });
    expect(result.errors).toContain(
      'Intermarket intelligence analysis failed: cross-market source unavailable',
    );
  });

  it('fails the MIS result when sector analysis unexpectedly throws', async () => {
    const throwingService = new MarketIntelligenceOrchestrationService(
      registry,
      new MarketDataQualityService(),
      new MarketDataNormalizationService(),
      new MarketRegimeDetectionService(),
      new TechnicalIntelligenceService(
        new PriceTrendService(),
        new MomentumService(),
        new VolatilityService(),
        new VolumeService(),
        new SupportResistanceService(),
        new MarketStructureService(new FibonacciSwingService()),
        new CandlestickService(),
        new ChartPatternService(),
      ),
      new FundamentalIntelligenceService(),
      new NewsIntelligenceService(),
      new MacroIntelligenceService(),
      new IntermarketIntelligenceService(),
      {
        analyze: () => {
          throw new Error('sector source unavailable');
        },
      } as SectorIntelligenceService,
      createKnowledgeContextService(),
      createHistoricalSimilarityService(),
      createLiquidityStructureService(),
      createEvidenceFusionService(),
      createRiskIntelligenceService(),
    );

    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await throwingService.execute({
      query: { instrument: snapshot.instrument, interval: snapshot.interval },
      fundamentalData: completeFundamentalData,
      newsArticles: completeNewsArticles,
      macroData: completeMacroData,
      intermarketData: completeIntermarketData,
      sectorData: completeSectorData,
    });

    expect(result.status).toBe('FAILED');
    expect(result.stages.at(-1)).toMatchObject({
      stage: 'SECTOR_INTELLIGENCE',
      status: 'FAILED',
    });
    expect(result.errors).toContain(
      'Sector intelligence analysis failed: sector source unavailable',
    );
  });

  it('fails the MIS result when knowledge-context analysis unexpectedly throws', async () => {
    const throwingService = new MarketIntelligenceOrchestrationService(
      registry,
      new MarketDataQualityService(),
      new MarketDataNormalizationService(),
      new MarketRegimeDetectionService(),
      new TechnicalIntelligenceService(
        new PriceTrendService(),
        new MomentumService(),
        new VolatilityService(),
        new VolumeService(),
        new SupportResistanceService(),
        new MarketStructureService(new FibonacciSwingService()),
        new CandlestickService(),
        new ChartPatternService(),
      ),
      new FundamentalIntelligenceService(),
      new NewsIntelligenceService(),
      new MacroIntelligenceService(),
      new IntermarketIntelligenceService(),
      new SectorIntelligenceService(),
      {
        analyze: async () => {
          throw new Error('knowledge retrieval unavailable');
        },
      } as KnowledgeContextService,
      createHistoricalSimilarityService(),
      createLiquidityStructureService(),
      createEvidenceFusionService(),
      createRiskIntelligenceService(),
    );
    registry.register({
      providerName: 'test-provider',
      supports: () => true,
      getMarketSnapshot: async () => snapshot,
    });

    const result = await throwingService.execute({
      query: { instrument: snapshot.instrument, interval: snapshot.interval },
      fundamentalData: completeFundamentalData,
      newsArticles: completeNewsArticles,
      macroData: completeMacroData,
      intermarketData: completeIntermarketData,
      sectorData: completeSectorData,
    });

    expect(result.status).toBe('FAILED');
    expect(result.stages.at(-1)).toMatchObject({
      stage: 'KNOWLEDGE_CONTEXT',
      status: 'FAILED',
    });
    expect(result.errors).toContain(
      'Knowledge context analysis failed: knowledge retrieval unavailable',
    );
  });
});
