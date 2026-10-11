import type { FundamentalIntelligenceResult } from '../fundamental/fundamental-intelligence.types';
import type { HistoricalSimilarityIntelligenceResult } from '../historical-similarity/historical-similarity.types';
import type { IntermarketIntelligenceResult } from '../intermarket-intelligence/intermarket-intelligence.types';
import type { KnowledgeContextResult } from '../knowledge-context/knowledge-context.types';
import type { LiquidityStructureResult } from '../liquidity-structure/liquidity-structure.types';
import type { MacroIntelligenceResult } from '../macro-intelligence/macro-intelligence.types';
import type { MarketRegimeResult } from '../market-regime/market-regime-detection.service';
import type { NewsIntelligenceResult } from '../news-intelligence/news-intelligence.types';
import type { SectorIntelligenceResult } from '../sector-intelligence/sector-intelligence.types';
import type { TechnicalIntelligenceResult } from '../technical/orchestration/technical-intelligence.types';
import type { EvidenceSignal } from '../pattern-intelligence/decision/decision-model.types';

export type EvidenceFusionStatus = 'SUCCESS' | 'DEGRADED' | 'FAILED';
export type EvidenceFusionAssessment =
  | 'BULLISH_LEAN'
  | 'BEARISH_LEAN'
  | 'BALANCED'
  | 'CONFLICTED'
  | 'INSUFFICIENT_EVIDENCE';

export interface EvidenceFusionRequest {
  readonly requestId: string;
  readonly asOf: string;
  readonly regime: MarketRegimeResult | null;
  readonly technical: TechnicalIntelligenceResult | null;
  readonly fundamental: FundamentalIntelligenceResult | null;
  readonly news: NewsIntelligenceResult | null;
  readonly macro: MacroIntelligenceResult | null;
  readonly intermarket: IntermarketIntelligenceResult | null;
  readonly sector: SectorIntelligenceResult | null;
  readonly knowledgeContext: KnowledgeContextResult | null;
  readonly historicalSimilarity: HistoricalSimilarityIntelligenceResult | null;
  readonly liquidityStructure: LiquidityStructureResult | null;
}

export interface FusedEvidenceItem {
  readonly signal: EvidenceSignal;
  readonly sourceFamily: string;
  readonly dependencyIds: readonly string[];
  readonly availableAt: string;
  readonly freshness: number;
  readonly sourceReference: string;
}

export interface EvidenceFusionResult {
  readonly version: 'EFE-1.0';
  readonly analyzedAt: string;
  readonly status: EvidenceFusionStatus;
  readonly assessment: EvidenceFusionAssessment;
  /** Evidence balance on [-100, 100]; this is not a probability or confidence score. */
  readonly directionalBalance: number | null;
  readonly evidenceTotals: {
    readonly bullish: number;
    readonly bearish: number;
    readonly neutralCount: number;
    readonly unknownCount: number;
  };
  readonly evidence: readonly FusedEvidenceItem[];
  readonly excludedEvidence: readonly {
    readonly id: string;
    readonly reason: string;
  }[];
  readonly unresolvedConflicts: readonly string[];
  readonly dependencies: readonly string[];
  readonly missingSources: readonly string[];
  readonly limitations: readonly string[];
  readonly provenance: {
    readonly requestId: string;
    readonly asOf: string;
    readonly methodologyVersion: 'EFE-1.0';
    readonly sourceReferences: readonly string[];
  };
}
