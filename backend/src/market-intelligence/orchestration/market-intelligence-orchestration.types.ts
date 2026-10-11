import {
  MarketDataInterval,
  MarketInstrument,
  MarketSnapshot,
  DataQualityResult,
} from '../domain/market.types';
import { MarketDataQuery } from '../adapters/market-data.adapter';
import { MarketRegimeResult } from '../market-regime/market-regime-detection.service';
import { TechnicalIntelligenceResult } from '../technical/orchestration/technical-intelligence.types';
import {
  FundamentalFinancialData,
  FundamentalIntelligenceResult,
} from '../fundamental/fundamental-intelligence.types';
import {
  NewsArticleInput,
  NewsIntelligenceResult,
} from '../news-intelligence/news-intelligence.types';
import {
  MacroDataInput,
  MacroIntelligenceResult,
} from '../macro-intelligence/macro-intelligence.types';
import {
  IntermarketRelationshipInput,
  IntermarketIntelligenceResult,
} from '../intermarket-intelligence/intermarket-intelligence.types';
import {
  SectorAnalysisInput,
  SectorIntelligenceResult,
} from '../sector-intelligence/sector-intelligence.types';
import { KnowledgeContextResult } from '../knowledge-context/knowledge-context.types';
import {
  HistoricalSimilarityInput,
  HistoricalSimilarityIntelligenceResult,
} from '../historical-similarity/historical-similarity.types';
import {
  LiquidityStructureOptions,
  LiquidityStructureResult,
} from '../liquidity-structure/liquidity-structure.types';
import { EvidenceFusionResult } from '../evidence-fusion/evidence-fusion.types';
import { RiskStateUpdate } from '../risk-intelligence/risk-intelligence.types';
import {
  ScenarioIntelligenceOptions,
  ScenarioIntelligenceResult,
} from '../scenario-intelligence/scenario-intelligence.types';
import { ConfidenceCalibrationResult } from '../confidence-calibration/confidence-calibration.types';
import { ExplanationResult } from '../explanation/explanation.types';
import { MarketReport } from '../reporting/market-report.types';

export interface MarketIntelligenceRequest {
  readonly query: MarketDataQuery;
  readonly requestId?: string;
  readonly fundamentalData?: FundamentalFinancialData;
  readonly newsArticles?: readonly NewsArticleInput[];
  readonly macroData?: MacroDataInput;
  readonly intermarketData?: IntermarketRelationshipInput;
  readonly sectorData?: SectorAnalysisInput;
  readonly knowledgeRetrieval?: {
    readonly enabled?: boolean;
    readonly maxItems?: number;
  };
  readonly historicalSimilarity?: HistoricalSimilarityInput;
  readonly liquidityStructure?: LiquidityStructureOptions;
  readonly scenarioIntelligence?: ScenarioIntelligenceOptions;
}

export type MarketIntelligenceStatus = 'SUCCESS' | 'DEGRADED' | 'FAILED';

export type MarketIntelligenceStageName =
  | 'DATA_ACQUISITION'
  | 'INITIAL_DATA_QUALITY'
  | 'NORMALIZATION'
  | 'NORMALIZED_DATA_QUALITY'
  | 'MARKET_REGIME'
  | 'TECHNICAL_INTELLIGENCE'
  | 'FUNDAMENTAL_INTELLIGENCE'
  | 'NEWS_INTELLIGENCE'
  | 'MACRO_INTELLIGENCE'
  | 'INTERMARKET_INTELLIGENCE'
  | 'SECTOR_INTELLIGENCE'
  | 'KNOWLEDGE_CONTEXT'
  | 'HISTORICAL_SIMILARITY'
  | 'LIQUIDITY_STRUCTURE'
  | 'EVIDENCE_FUSION'
  | 'RISK_INTELLIGENCE'
  | 'SCENARIO_INTELLIGENCE'
  | 'CONFIDENCE_CALIBRATION'
  | 'EXPLANATION'
  | 'MARKET_REPORT';

export type MarketIntelligenceStageStatus = 'SUCCESS' | 'DEGRADED' | 'FAILED';

export interface MarketIntelligenceStageRecord {
  readonly stage: MarketIntelligenceStageName;
  readonly status: MarketIntelligenceStageStatus;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly latencyMs: number;
  readonly message: string | null;
}

export interface MarketIntelligenceResult {
  readonly contractVersion: 'MIS-ORCHESTRATION-1.0';
  readonly orchestrationId: string;
  readonly requestId: string;
  readonly generatedAt: string;
  readonly status: MarketIntelligenceStatus;
  readonly instrument: MarketInstrument;
  readonly interval: MarketDataInterval;
  readonly snapshot: MarketSnapshot | null;
  readonly initialDataQuality: DataQualityResult | null;
  readonly normalizedDataQuality: DataQualityResult | null;
  readonly marketRegime: MarketRegimeResult | null;
  readonly technicalIntelligence: TechnicalIntelligenceResult | null;
  readonly fundamentalIntelligence: FundamentalIntelligenceResult | null;
  readonly newsIntelligence: NewsIntelligenceResult | null;
  readonly macroIntelligence: MacroIntelligenceResult | null;
  readonly intermarketIntelligence: IntermarketIntelligenceResult | null;
  readonly sectorIntelligence: SectorIntelligenceResult | null;
  readonly knowledgeContext: KnowledgeContextResult | null;
  readonly historicalSimilarity: HistoricalSimilarityIntelligenceResult | null;
  readonly liquidityStructure: LiquidityStructureResult | null;
  readonly evidenceFusion: EvidenceFusionResult | null;
  readonly riskIntelligence: RiskStateUpdate | null;
  readonly scenarioIntelligence: ScenarioIntelligenceResult | null;
  readonly confidenceCalibration: ConfidenceCalibrationResult | null;
  readonly explanation: ExplanationResult | null;
  readonly marketReport: MarketReport | null;
  readonly stages: readonly MarketIntelligenceStageRecord[];
  readonly errors: readonly string[];
  readonly latencyMs: number;
}
