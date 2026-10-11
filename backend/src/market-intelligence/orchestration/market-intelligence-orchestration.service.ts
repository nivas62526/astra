import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { MarketDataAdapterRegistry } from '../adapters/market-data-adapter.registry';
import { MarketSnapshot } from '../domain/market.types';
import { MarketDataQualityService } from '../data-quality/data-quality.service';
import {
  MarketRegimeDetectionService,
  MarketRegimeResult,
} from '../market-regime/market-regime-detection.service';
import { MarketDataNormalizationService } from '../normalization/market-normalization.service';
import { TechnicalIntelligenceService } from '../technical/orchestration/technical-intelligence.service';
import { FundamentalIntelligenceResult } from '../fundamental/fundamental-intelligence.types';
import { FundamentalIntelligenceService } from '../fundamental/fundamental-intelligence.service';
import { NewsIntelligenceResult } from '../news-intelligence/news-intelligence.types';
import { NewsIntelligenceService } from '../news-intelligence/news-intelligence.service';
import { MacroIntelligenceResult } from '../macro-intelligence/macro-intelligence.types';
import { MacroIntelligenceService } from '../macro-intelligence/macro-intelligence.service';
import { IntermarketIntelligenceResult } from '../intermarket-intelligence/intermarket-intelligence.types';
import { IntermarketIntelligenceService } from '../intermarket-intelligence/intermarket-intelligence.service';
import { SectorIntelligenceResult } from '../sector-intelligence/sector-intelligence.types';
import { SectorIntelligenceService } from '../sector-intelligence/sector-intelligence.service';
import { KnowledgeContextResult } from '../knowledge-context/knowledge-context.types';
import { KnowledgeContextService } from '../knowledge-context/knowledge-context.service';
import { HistoricalSimilarityIntelligenceResult } from '../historical-similarity/historical-similarity.types';
import { HistoricalSimilarityIntelligenceService } from '../historical-similarity/historical-similarity.service';
import { LiquidityStructureResult } from '../liquidity-structure/liquidity-structure.types';
import { LiquidityStructureService } from '../liquidity-structure/liquidity-structure.service';
import { EvidenceFusionResult } from '../evidence-fusion/evidence-fusion.types';
import { EvidenceFusionService } from '../evidence-fusion/evidence-fusion.service';
import { RiskStateUpdate } from '../risk-intelligence/risk-intelligence.types';
import { RiskIntelligenceService } from '../risk-intelligence/risk-intelligence.service';
import { ScenarioIntelligenceService } from '../scenario-intelligence/scenario-intelligence.service';
import { ScenarioIntelligenceResult } from '../scenario-intelligence/scenario-intelligence.types';
import { ConfidenceCalibrationService } from '../confidence-calibration/confidence-calibration.service';
import { ConfidenceCalibrationResult } from '../confidence-calibration/confidence-calibration.types';
import { ExplanationService } from '../explanation/explanation.service';
import { ExplanationResult } from '../explanation/explanation.types';
import { MarketReportService } from '../reporting/market-report.service';
import { MarketReport } from '../reporting/market-report.types';

import {
  MarketIntelligenceRequest,
  MarketIntelligenceResult,
  MarketIntelligenceStageName,
  MarketIntelligenceStageRecord,
  MarketIntelligenceStageStatus,
  MarketIntelligenceStatus,
} from './market-intelligence-orchestration.types';

interface StageTimer {
  readonly stage: MarketIntelligenceStageName;
  readonly startedAt: string;
  readonly startMs: number;
}

function startStage(stage: MarketIntelligenceStageName): StageTimer {
  return {
    stage,
    startedAt: new Date().toISOString(),
    startMs: Date.now(),
  };
}

function finishStage(
  timer: StageTimer,
  status: MarketIntelligenceStageStatus,
  message: string | null = null,
): MarketIntelligenceStageRecord {
  return Object.freeze({
    stage: timer.stage,
    status,
    startedAt: timer.startedAt,
    completedAt: new Date().toISOString(),
    latencyMs: Date.now() - timer.startMs,
    message,
  });
}

@Injectable()
export class MarketIntelligenceOrchestrationService {
  constructor(
    private readonly adapterRegistry: MarketDataAdapterRegistry,
    private readonly dataQuality: MarketDataQualityService,
    private readonly normalization: MarketDataNormalizationService,
    private readonly marketRegime: MarketRegimeDetectionService,
    private readonly technicalIntelligenceService: TechnicalIntelligenceService,
    private readonly fundamentalIntelligenceService: FundamentalIntelligenceService,
    private readonly newsIntelligenceService: NewsIntelligenceService,
    private readonly macroIntelligenceService: MacroIntelligenceService,
    private readonly intermarketIntelligenceService: IntermarketIntelligenceService,
    private readonly sectorIntelligenceService: SectorIntelligenceService,
    private readonly knowledgeContextService: KnowledgeContextService,
    private readonly historicalSimilarityService: HistoricalSimilarityIntelligenceService,
    private readonly liquidityStructureService: LiquidityStructureService,
    private readonly evidenceFusionService: EvidenceFusionService,
    private readonly riskIntelligenceService: RiskIntelligenceService,
    private readonly scenarioIntelligenceService = new ScenarioIntelligenceService(),
    private readonly confidenceCalibrationService = new ConfidenceCalibrationService(),
    private readonly explanationService = new ExplanationService(),
    private readonly marketReportService = new MarketReportService(),
  ) {}

  async execute(
    request: MarketIntelligenceRequest,
  ): Promise<MarketIntelligenceResult> {
    const startedAt = Date.now();
    const orchestrationId = randomUUID();
    const requestId = request.requestId?.trim() || randomUUID();
    const generatedAt = new Date().toISOString();

    const stages: MarketIntelligenceStageRecord[] = [];
    const errors: string[] = [];

    let snapshot: MarketSnapshot | null = null;
    let initialDataQuality = null as ReturnType<
      MarketDataQualityService['validate']
    > | null;
    let normalizedDataQuality = null as ReturnType<
      MarketDataQualityService['validate']
    > | null;
    let regime: MarketRegimeResult | null = null;
    let technicalIntelligence: ReturnType<
      TechnicalIntelligenceService['analyze']
    > | null = null;
    let fundamentalIntelligence: FundamentalIntelligenceResult | null = null;
    let newsIntelligence: NewsIntelligenceResult | null = null;
    let macroIntelligence: MacroIntelligenceResult | null = null;
    let intermarketIntelligence: IntermarketIntelligenceResult | null = null;
    let sectorIntelligence: SectorIntelligenceResult | null = null;
    let knowledgeContext: KnowledgeContextResult | null = null;
    let historicalSimilarity: HistoricalSimilarityIntelligenceResult | null =
      null;
    let liquidityStructure: LiquidityStructureResult | null = null;
    let evidenceFusion: EvidenceFusionResult | null = null;
    let riskIntelligence: RiskStateUpdate | null = null;
    let scenarioIntelligence: ScenarioIntelligenceResult | null = null;
    let confidenceCalibration: ConfidenceCalibrationResult | null = null;
    let explanation: ExplanationResult | null = null;
    let marketReport: MarketReport | null = null;
    let status: MarketIntelligenceStatus = 'SUCCESS';

    const finish = (
      resultStatus: MarketIntelligenceStatus,
    ): MarketIntelligenceResult => ({
      contractVersion: 'MIS-ORCHESTRATION-1.0',
      orchestrationId,
      requestId,
      generatedAt,
      status: resultStatus,
      instrument: request.query.instrument,
      interval: request.query.interval,
      snapshot,
      initialDataQuality,
      normalizedDataQuality,
      marketRegime: regime,
      technicalIntelligence,
      fundamentalIntelligence,
      newsIntelligence,
      macroIntelligence,
      intermarketIntelligence,
      sectorIntelligence,
      knowledgeContext,
      historicalSimilarity,
      liquidityStructure,
      evidenceFusion,
      riskIntelligence,
      scenarioIntelligence,
      confidenceCalibration,
      explanation,
      marketReport,
      stages: [...stages],
      errors: [...errors],
      latencyMs: Date.now() - startedAt,
    });

    // Stage 1: Acquire actual data from a registered provider.
    const acquisitionTimer = startStage('DATA_ACQUISITION');

    try {
      snapshot = await this.adapterRegistry.getMarketSnapshot(request.query);

      if (
        !snapshot ||
        !Array.isArray(snapshot.candles) ||
        snapshot.candles.length === 0
      ) {
        throw new Error('The provider returned no market candles.');
      }

      stages.push(finishStage(acquisitionTimer, 'SUCCESS'));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Market data acquisition failed.';

      errors.push(message);
      stages.push(finishStage(acquisitionTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 2: Validate the provider's original data before normalization.
    const initialQualityTimer = startStage('INITIAL_DATA_QUALITY');

    try {
      initialDataQuality = this.dataQuality.validate(snapshot);

      const blockingIssues = initialDataQuality.issues.filter(
        (issue) => issue.severity === 'ERROR' && issue.code !== 'OUT_OF_ORDER',
      );

      if (blockingIssues.length > 0) {
        const message = `Original market data failed quality checks: ${blockingIssues
          .map((issue) => issue.code)
          .join(', ')}`;

        errors.push(message);
        stages.push(finishStage(initialQualityTimer, 'FAILED', message));
        return finish('FAILED');
      }

      const orderingOnly = !initialDataQuality.valid;

      if (orderingOnly) {
        status = 'DEGRADED';
      }

      stages.push(
        finishStage(
          initialQualityTimer,
          orderingOnly ? 'DEGRADED' : 'SUCCESS',
          orderingOnly
            ? 'Original candles were out of order; normalization will sort them.'
            : null,
        ),
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Initial data quality validation failed.';

      errors.push(message);
      stages.push(finishStage(initialQualityTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 3: Normalize data only after the original snapshot is checked.
    const normalizationTimer = startStage('NORMALIZATION');

    try {
      snapshot = this.normalization.normalize(snapshot);
      stages.push(finishStage(normalizationTimer, 'SUCCESS'));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Market data normalization failed.';

      errors.push(message);
      stages.push(finishStage(normalizationTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 4: Verify normalized data before running market analysis.
    const normalizedQualityTimer = startStage('NORMALIZED_DATA_QUALITY');

    try {
      normalizedDataQuality = this.dataQuality.validate(snapshot);

      if (!normalizedDataQuality.valid) {
        const message = `Normalized market data failed quality checks: ${normalizedDataQuality.issues
          .map((issue) => issue.code)
          .join(', ')}`;

        errors.push(message);
        stages.push(finishStage(normalizedQualityTimer, 'FAILED', message));
        return finish('FAILED');
      }

      snapshot = {
        ...snapshot,
        dataQuality: normalizedDataQuality,
      };

      stages.push(finishStage(normalizedQualityTimer, 'SUCCESS'));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Normalized data quality validation failed.';

      errors.push(message);
      stages.push(finishStage(normalizedQualityTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 5: Run the existing market-regime engine.
    const regimeTimer = startStage('MARKET_REGIME');

    try {
      regime = this.marketRegime.detect(snapshot);
      stages.push(finishStage(regimeTimer, 'SUCCESS'));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Market regime detection failed.';

      errors.push(message);
      stages.push(finishStage(regimeTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 6: Run the technical intelligence aggregator after regime detection.
    const technicalTimer = startStage('TECHNICAL_INTELLIGENCE');

    try {
      technicalIntelligence =
        this.technicalIntelligenceService.analyze(snapshot);
      stages.push(finishStage(technicalTimer, 'SUCCESS'));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Technical intelligence analysis failed.';

      errors.push(message);
      stages.push(finishStage(technicalTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 7: Financial statements are a separate input source from OHLCV.
    // Their absence degrades the report but does not make technical analysis invalid.
    const fundamentalTimer = startStage('FUNDAMENTAL_INTELLIGENCE');

    try {
      fundamentalIntelligence = this.fundamentalIntelligenceService.analyze(
        snapshot,
        request.fundamentalData,
      );

      if (fundamentalIntelligence.availability === 'AVAILABLE') {
        stages.push(finishStage(fundamentalTimer, 'SUCCESS'));
      } else {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            fundamentalTimer,
            'DEGRADED',
            fundamentalIntelligence.availability === 'UNAVAILABLE'
              ? 'Financial data was not supplied.'
              : 'Financial data is incomplete; only safe ratios were calculated.',
          ),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Fundamental intelligence analysis failed: ${error.message}`
          : 'Fundamental intelligence analysis failed.';

      errors.push(message);
      stages.push(finishStage(fundamentalTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 8: News is explicit, provider-neutral evidence. An absent feed does
    // not invalidate the preceding technical or financial analysis.
    const newsTimer = startStage('NEWS_INTELLIGENCE');

    try {
      newsIntelligence = this.newsIntelligenceService.analyze(
        snapshot.instrument,
        request.newsArticles,
      );

      if (newsIntelligence.availability === 'AVAILABLE') {
        stages.push(finishStage(newsTimer, 'SUCCESS'));
      } else {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            newsTimer,
            'DEGRADED',
            newsIntelligence.availability === 'UNAVAILABLE'
              ? 'No usable news evidence was supplied.'
              : 'News evidence is incomplete; only supported assessments were returned.',
          ),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `News intelligence analysis failed: ${error.message}`
          : 'News intelligence analysis failed.';

      errors.push(message);
      stages.push(finishStage(newsTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 9: Macro evidence is an explicitly supplied economic-data input.
    // Missing coverage degrades the report without invalidating prior stages.
    const macroTimer = startStage('MACRO_INTELLIGENCE');

    try {
      macroIntelligence = this.macroIntelligenceService.analyze(
        request.macroData,
      );

      if (macroIntelligence.availability === 'AVAILABLE') {
        stages.push(finishStage(macroTimer, 'SUCCESS'));
      } else {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            macroTimer,
            'DEGRADED',
            macroIntelligence.availability === 'UNAVAILABLE'
              ? 'No usable macroeconomic evidence was supplied.'
              : 'Macroeconomic evidence is incomplete or stale.',
          ),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Macro intelligence analysis failed: ${error.message}`
          : 'Macro intelligence analysis failed.';

      errors.push(message);
      stages.push(finishStage(macroTimer, 'FAILED', message));
      return finish('FAILED');
    }

    const intermarketTimer = startStage('INTERMARKET_INTELLIGENCE');
    try {
      intermarketIntelligence = this.intermarketIntelligenceService.analyze(
        request.intermarketData,
      );
      if (intermarketIntelligence.availability === 'AVAILABLE') {
        stages.push(finishStage(intermarketTimer, 'SUCCESS'));
      } else {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            intermarketTimer,
            'DEGRADED',
            intermarketIntelligence.availability === 'UNAVAILABLE'
              ? 'No usable intermarket evidence was supplied.'
              : 'Intermarket evidence is incomplete.',
          ),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Intermarket intelligence analysis failed: ${error.message}`
          : 'Intermarket intelligence analysis failed.';
      errors.push(message);
      stages.push(finishStage(intermarketTimer, 'FAILED', message));
      return finish('FAILED');
    }

    const sectorTimer = startStage('SECTOR_INTELLIGENCE');
    try {
      sectorIntelligence = this.sectorIntelligenceService.analyze(
        request.sectorData,
      );
      if (sectorIntelligence.availability === 'AVAILABLE') {
        stages.push(finishStage(sectorTimer, 'SUCCESS'));
      } else {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            sectorTimer,
            'DEGRADED',
            sectorIntelligence.availability === 'UNAVAILABLE'
              ? 'No usable sector evidence was supplied.'
              : 'Sector evidence is incomplete.',
          ),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Sector intelligence analysis failed: ${error.message}`
          : 'Sector intelligence analysis failed.';
      errors.push(message);
      stages.push(finishStage(sectorTimer, 'FAILED', message));
      return finish('FAILED');
    }

    const knowledgeContextTimer = startStage('KNOWLEDGE_CONTEXT');
    try {
      knowledgeContext = await this.knowledgeContextService.analyze({
        instrument: snapshot.instrument,
        analysisAt: new Date().toISOString(),
        dataQuality: normalizedDataQuality,
        technicalIntelligence,
        fundamentalIntelligence,
        newsIntelligence,
        macroIntelligence,
        intermarketIntelligence,
        sectorIntelligence,
        retrieval: request.knowledgeRetrieval,
      });
      if (knowledgeContext.availability === 'AVAILABLE') {
        stages.push(finishStage(knowledgeContextTimer, 'SUCCESS'));
      } else {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            knowledgeContextTimer,
            'DEGRADED',
            knowledgeContext.availability === 'UNAVAILABLE'
              ? 'No usable knowledge context could be constructed.'
              : 'Knowledge context is partial; limitations are retained.',
          ),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Knowledge context analysis failed: ${error.message}`
          : 'Knowledge context analysis failed.';
      errors.push(message);
      stages.push(finishStage(knowledgeContextTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 13: reuse 006I's validated, leakage-safe similarity engine. KCE
    // is context only; it is never converted into an invented feature vector.
    const historicalSimilarityTimer = startStage('HISTORICAL_SIMILARITY');
    try {
      if (!knowledgeContext) {
        throw new Error('Knowledge context result was not produced.');
      }

      historicalSimilarity = await this.historicalSimilarityService.analyze({
        context: knowledgeContext,
        input: request.historicalSimilarity,
        requestId,
      });

      if (historicalSimilarity.availability === 'AVAILABLE') {
        stages.push(finishStage(historicalSimilarityTimer, 'SUCCESS'));
      } else {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            historicalSimilarityTimer,
            'DEGRADED',
            historicalSimilarity.availability === 'UNAVAILABLE'
              ? 'Historical similarity is unavailable; no historical evidence was fabricated.'
              : 'Historical similarity returned limited or no compatible history.',
          ),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Historical similarity analysis failed: ${error.message}`
          : 'Historical similarity analysis failed.';
      errors.push(message);
      stages.push(finishStage(historicalSimilarityTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 14 uses valid candles and technical outputs. Historical similarity
    // is contextual only, so its absence cannot manufacture or block structure.
    const liquidityStructureTimer = startStage('LIQUIDITY_STRUCTURE');
    try {
      if (!snapshot || !technicalIntelligence) {
        throw new Error(
          'Validated snapshot and technical intelligence are required.',
        );
      }
      liquidityStructure = this.liquidityStructureService.analyze({
        requestId,
        snapshot,
        dataQuality: normalizedDataQuality,
        technicalIntelligence,
        historicalSimilarity,
        ...request.liquidityStructure,
      });
      if (liquidityStructure.status === 'SUCCESS') {
        stages.push(finishStage(liquidityStructureTimer, 'SUCCESS'));
      } else if (liquidityStructure.status === 'DEGRADED') {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            liquidityStructureTimer,
            'DEGRADED',
            'Liquidity/structure evidence is limited; limitations were retained.',
          ),
        );
      } else {
        const message =
          liquidityStructure.limitations[0] ??
          'Liquidity/structure analysis failed.';
        errors.push(message);
        stages.push(finishStage(liquidityStructureTimer, 'FAILED', message));
        return finish('FAILED');
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Liquidity/structure analysis failed: ${error.message}`
          : 'Liquidity/structure analysis failed.';
      errors.push(message);
      stages.push(finishStage(liquidityStructureTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 15 converts validated upstream findings into a dependency-aware,
    // traceable assessment. It is not the confidence or decision engine.
    const evidenceFusionTimer = startStage('EVIDENCE_FUSION');
    try {
      evidenceFusion = this.evidenceFusionService.analyze({
        requestId,
        asOf: new Date().toISOString(),
        regime,
        technical: technicalIntelligence,
        fundamental: fundamentalIntelligence,
        news: newsIntelligence,
        macro: macroIntelligence,
        intermarket: intermarketIntelligence,
        sector: sectorIntelligence,
        knowledgeContext,
        historicalSimilarity,
        liquidityStructure,
      });
      if (evidenceFusion.status === 'FAILED') {
        const message =
          evidenceFusion.limitations[0] ?? 'Evidence fusion analysis failed.';
        errors.push(message);
        stages.push(finishStage(evidenceFusionTimer, 'FAILED', message));
        return finish('FAILED');
      }
      if (evidenceFusion.status === 'DEGRADED') {
        status = 'DEGRADED';
        stages.push(
          finishStage(
            evidenceFusionTimer,
            'DEGRADED',
            'Evidence fusion retained missing, excluded, or dependency-limited evidence.',
          ),
        );
      } else {
        stages.push(finishStage(evidenceFusionTimer, 'SUCCESS'));
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Evidence fusion analysis failed: ${error.message}`
          : 'Evidence fusion analysis failed.';
      errors.push(message);
      stages.push(finishStage(evidenceFusionTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 16 is a risk-state assessment, not a recommendation. Its fast
    // path is also available independently for new risk events.
    const riskIntelligenceTimer = startStage('RISK_INTELLIGENCE');
    try {
      if (!snapshot) {
        throw new Error('Validated snapshot is required for risk analysis.');
      }
      const asOf =
        snapshot.candles.at(-1)?.timestamp ?? new Date().toISOString();
      riskIntelligence = this.riskIntelligenceService.assess({
        requestId,
        instrument: snapshot.instrument,
        asOf,
        event: {
          eventId: `${requestId}:full-risk`,
          eventTime: asOf,
          kind: 'FULL_REASSESSMENT',
          reason: 'MIS Stage 16 full reassessment.',
        },
        dataQuality: normalizedDataQuality,
        technical: technicalIntelligence,
        regime,
        evidenceFusion,
        liquidityStructure,
        historicalSimilarity,
      });
      if (riskIntelligence.status === 'BLOCKED') {
        const message =
          riskIntelligence.blockingReasons[0] ?? 'Risk assessment is blocked.';
        errors.push(message);
        stages.push(finishStage(riskIntelligenceTimer, 'FAILED', message));
        status = 'FAILED';
      }
      if (
        (riskIntelligence.status !== 'BLOCKED' &&
          riskIntelligence.completeness !== 'FULL') ||
        (riskIntelligence.status !== 'BLOCKED' &&
          riskIntelligence.status !== 'ACCEPTABLE_WITHIN_POLICY')
      ) {
        if (status !== 'FAILED') status = 'DEGRADED';
        stages.push(
          finishStage(
            riskIntelligenceTimer,
            'DEGRADED',
            'Risk assessment retained elevated, severe, or unknown risk factors.',
          ),
        );
      } else if (riskIntelligence.status !== 'BLOCKED') {
        stages.push(finishStage(riskIntelligenceTimer, 'SUCCESS'));
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Risk intelligence analysis failed: ${error.message}`
          : 'Risk intelligence analysis failed.';
      errors.push(message);
      stages.push(finishStage(riskIntelligenceTimer, 'FAILED', message));
      return finish('FAILED');
    }

    // Stage 17 turns the validated evidence and the current risk state into
    // conditional possibilities. It deliberately does not calculate a trade
    // signal, probability, or unvalidated numerical target.
    const scenarioIntelligenceTimer = startStage('SCENARIO_INTELLIGENCE');
    try {
      if (!snapshot || !riskIntelligence) {
        throw new Error(
          'Validated snapshot and risk intelligence are required.',
        );
      }
      const asOf =
        snapshot.candles.at(-1)?.timestamp ?? new Date().toISOString();
      scenarioIntelligence = this.scenarioIntelligenceService.assess({
        requestId,
        instrument: snapshot.instrument,
        asOf,
        eventId: `${requestId}:full-scenario`,
        eventTime: asOf,
        horizon: request.scenarioIntelligence?.horizon,
        regime,
        technical: technicalIntelligence,
        knowledgeContext,
        historicalSimilarity,
        liquidityStructure,
        evidenceFusion,
        riskIntelligence,
      });
      if (scenarioIntelligence.availability === 'UNAVAILABLE') {
        status = status === 'FAILED' ? 'FAILED' : 'DEGRADED';
        stages.push(
          finishStage(
            scenarioIntelligenceTimer,
            'DEGRADED',
            scenarioIntelligence.warnings[0] ??
              'Scenario evidence is unavailable.',
          ),
        );
      } else if (scenarioIntelligence.availability === 'PARTIAL') {
        if (status !== 'FAILED') status = 'DEGRADED';
        stages.push(
          finishStage(
            scenarioIntelligenceTimer,
            'DEGRADED',
            'Scenario set retained evidence or risk limitations.',
          ),
        );
      } else {
        stages.push(finishStage(scenarioIntelligenceTimer, 'SUCCESS'));
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Scenario intelligence analysis failed: ${error.message}`
          : 'Scenario intelligence analysis failed.';
      errors.push(message);
      stages.push(finishStage(scenarioIntelligenceTimer, 'FAILED', message));
      return finish('FAILED');
    }

    const confidenceCalibrationTimer = startStage('CONFIDENCE_CALIBRATION');
    try {
      if (!snapshot || !scenarioIntelligence) {
        throw new Error(
          'Validated snapshot and scenario intelligence are required.',
        );
      }
      confidenceCalibration = this.confidenceCalibrationService.assess({
        requestId,
        instrumentId: `${snapshot.instrument.exchange}:${snapshot.instrument.symbol}`,
        asOf: scenarioIntelligence.asOf,
        regime,
        knowledgeContext,
        evidenceFusion,
        riskIntelligence,
        scenarioIntelligence,
      });
      if (confidenceCalibration.status !== 'AVAILABLE') {
        if (status !== 'FAILED') status = 'DEGRADED';
        stages.push(
          finishStage(
            confidenceCalibrationTimer,
            'DEGRADED',
            confidenceCalibration.warnings[0] ??
              'Confidence assessment is partial.',
          ),
        );
      } else {
        stages.push(finishStage(confidenceCalibrationTimer, 'SUCCESS'));
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Confidence calibration failed: ${error.message}`
          : 'Confidence calibration failed.';
      errors.push(message);
      stages.push(finishStage(confidenceCalibrationTimer, 'FAILED', message));
      return finish('FAILED');
    }

    const explanationTimer = startStage('EXPLANATION');
    try {
      if (!snapshot || !confidenceCalibration) {
        throw new Error(
          'Validated snapshot and confidence calibration are required.',
        );
      }
      explanation = this.explanationService.explain({
        requestId,
        instrumentId: `${snapshot.instrument.exchange}:${snapshot.instrument.symbol}`,
        asOf: confidenceCalibration.asOf,
        regime,
        evidenceFusion,
        riskIntelligence,
        scenarioIntelligence,
        confidenceCalibration,
      });
      if (explanation.status === 'DEGRADED') {
        if (status !== 'FAILED') status = 'DEGRADED';
        stages.push(
          finishStage(
            explanationTimer,
            'DEGRADED',
            explanation.warnings[0] ??
              'Explanation has limited traceable claims.',
          ),
        );
      } else {
        stages.push(finishStage(explanationTimer, 'SUCCESS'));
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Explanation generation failed: ${error.message}`
          : 'Explanation generation failed.';
      errors.push(message);
      stages.push(finishStage(explanationTimer, 'FAILED', message));
      return finish('FAILED');
    }

    const marketReportTimer = startStage('MARKET_REPORT');
    try {
      if (!snapshot || !confidenceCalibration) {
        throw new Error(
          'Validated snapshot and confidence calibration are required.',
        );
      }
      marketReport = this.marketReportService.assemble({
        requestId,
        instrument: snapshot.instrument,
        asOf: confidenceCalibration.asOf,
        evidenceFusion,
        riskIntelligence,
        scenarioIntelligence,
        confidenceCalibration,
        explanation,
      });
      if (marketReport.status === 'COMPLETE') {
        stages.push(finishStage(marketReportTimer, 'SUCCESS'));
      } else if (marketReport.status === 'DEGRADED') {
        if (status !== 'FAILED') status = 'DEGRADED';
        stages.push(
          finishStage(
            marketReportTimer,
            'DEGRADED',
            'Report is consistent but has unavailable or degraded sections.',
          ),
        );
      } else {
        const message =
          'Report assembly was blocked by a consistency or hard-risk rule.';
        errors.push(message);
        stages.push(finishStage(marketReportTimer, 'FAILED', message));
        status = 'FAILED';
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? `Market report assembly failed: ${error.message}`
          : 'Market report assembly failed.';
      errors.push(message);
      stages.push(finishStage(marketReportTimer, 'FAILED', message));
      return finish('FAILED');
    }

    return finish(status);
  }
}
