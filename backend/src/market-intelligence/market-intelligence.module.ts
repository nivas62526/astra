import { TechnicalIntelligenceModule } from './technical/orchestration/technical-intelligence.module';
import { Module } from '@nestjs/common';
import { FundamentalIntelligenceModule } from './fundamental/fundamental-intelligence.module';
import { NewsIntelligenceModule } from './news-intelligence/news-intelligence.module';
import { MacroIntelligenceModule } from './macro-intelligence/macro-intelligence.module';
import { IntermarketIntelligenceModule } from './intermarket-intelligence/intermarket-intelligence.module';
import { SectorIntelligenceModule } from './sector-intelligence/sector-intelligence.module';
import { KnowledgeContextModule } from './knowledge-context/knowledge-context.module';
import { HistoricalSimilarityIntelligenceModule } from './historical-similarity/historical-similarity.module';
import { LiquidityStructureModule } from './liquidity-structure/liquidity-structure.module';
import { EvidenceFusionModule } from './evidence-fusion/evidence-fusion.module';
import { RiskIntelligenceModule } from './risk-intelligence/risk-intelligence.module';
import { ScenarioIntelligenceModule } from './scenario-intelligence/scenario-intelligence.module';
import { ConfidenceCalibrationModule } from './confidence-calibration/confidence-calibration.module';
import { ExplanationModule } from './explanation/explanation.module';
import { MarketReportModule } from './reporting/market-report.module';

import { MarketDataAdapterRegistry } from './adapters/market-data-adapter.registry';
import { SyntheticMarketDataAdapter } from './adapters/synthetic-market-data.adapter';
import { MarketDataQualityService } from './data-quality/data-quality.service';
import { MarketRegimeDetectionService } from './market-regime/market-regime-detection.service';
import { MarketDataNormalizationService } from './normalization/market-normalization.service';
import { MarketIntelligenceOrchestrationService } from './orchestration/market-intelligence-orchestration.service';
import { MarketController } from './api/market.controller';
import { TradeRiskService } from './trading/trade-risk.service';
import { TradeProposalService } from './trading/trade-proposal.service';

@Module({
  imports: [
    TechnicalIntelligenceModule,
    FundamentalIntelligenceModule,
    NewsIntelligenceModule,
    MacroIntelligenceModule,
    IntermarketIntelligenceModule,
    SectorIntelligenceModule,
    KnowledgeContextModule,
    HistoricalSimilarityIntelligenceModule,
    LiquidityStructureModule,
    EvidenceFusionModule,
    RiskIntelligenceModule,
    ScenarioIntelligenceModule,
    ConfidenceCalibrationModule,
    ExplanationModule,
    MarketReportModule,
  ],
  controllers: [MarketController],
  providers: [
    MarketDataAdapterRegistry,
    SyntheticMarketDataAdapter,
    MarketDataQualityService,
    MarketDataNormalizationService,
    MarketRegimeDetectionService,
    MarketIntelligenceOrchestrationService,
    TradeRiskService,
    TradeProposalService,
  ],
  exports: [
    MarketDataAdapterRegistry,
    MarketDataQualityService,
    MarketDataNormalizationService,
    MarketRegimeDetectionService,
    MarketIntelligenceOrchestrationService,
    TradeProposalService,
  ],
})
export class MarketIntelligenceModule {}
