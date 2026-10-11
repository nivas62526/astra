import { DataQualityResult, MarketInstrument } from '../domain/market.types';
import { FundamentalIntelligenceResult } from '../fundamental/fundamental-intelligence.types';
import { IntermarketIntelligenceResult } from '../intermarket-intelligence/intermarket-intelligence.types';
import { MacroIntelligenceResult } from '../macro-intelligence/macro-intelligence.types';
import { NewsIntelligenceResult } from '../news-intelligence/news-intelligence.types';
import { SectorIntelligenceResult } from '../sector-intelligence/sector-intelligence.types';
import { TechnicalIntelligenceResult } from '../technical/orchestration/technical-intelligence.types';

export type ContextSourceStage =
  | 'DATA_QUALITY'
  | 'TECHNICAL_INTELLIGENCE'
  | 'FUNDAMENTAL_INTELLIGENCE'
  | 'NEWS_INTELLIGENCE'
  | 'MACRO_INTELLIGENCE'
  | 'INTERMARKET_INTELLIGENCE'
  | 'SECTOR_INTELLIGENCE';
export type EvidencePolarity = 'SUPPORTING' | 'CONFLICTING' | 'NEUTRAL';
export type EvidenceRelationshipType =
  'SUPPORTS' | 'CONTRADICTS' | 'RELATED_TO' | 'DEPENDS_ON' | 'DUPLICATES';
export type ContextAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
export type SituationDirection = 'BULLISH' | 'BEARISH' | 'SIDEWAYS' | 'UNKNOWN';
export type SituationParticipation = 'BROAD' | 'NARROW' | 'MIXED' | 'UNKNOWN';
export type EvidenceAlignment =
  'ALIGNED' | 'MIXED' | 'CONFLICTING' | 'INSUFFICIENT';
export type DataCoverage = 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT';
export type KnowledgeRetrievalStatus =
  'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_CONFIGURED';

export interface KnowledgeContextRequest {
  readonly instrument: MarketInstrument;
  readonly analysisAt: string;
  readonly dataQuality?: DataQualityResult | null;
  readonly technicalIntelligence?: TechnicalIntelligenceResult | null;
  readonly fundamentalIntelligence?: FundamentalIntelligenceResult | null;
  readonly newsIntelligence?: NewsIntelligenceResult | null;
  readonly macroIntelligence?: MacroIntelligenceResult | null;
  readonly intermarketIntelligence?: IntermarketIntelligenceResult | null;
  readonly sectorIntelligence?: SectorIntelligenceResult | null;
  readonly retrieval?: {
    readonly enabled?: boolean;
    readonly maxItems?: number;
  };
}

export interface ContextEvidence {
  readonly id: string;
  readonly sourceStage: ContextSourceStage;
  readonly timestamp: string;
  readonly subject: string;
  readonly polarity: EvidencePolarity;
  readonly relevance: 'DIRECT' | 'SECTOR' | 'MARKET';
  readonly summary: string;
  readonly provenance: { readonly sourceId: string; readonly source: string };
  readonly freshness: 'CURRENT' | 'STALE' | 'UNKNOWN';
}

export interface EvidenceRelationship {
  readonly type: EvidenceRelationshipType;
  readonly fromEvidenceId: string;
  readonly toEvidenceId: string;
  readonly reason: string;
}

export interface KnowledgeItem {
  readonly id: string;
  readonly sourceId: string;
  readonly timestamp: string | null;
  readonly title: string;
  readonly relevance: number;
  readonly metadata: Readonly<Record<string, string>>;
}

export interface KnowledgeRetrievalResult {
  readonly status: KnowledgeRetrievalStatus;
  readonly items: readonly KnowledgeItem[];
  readonly note: string | null;
}

export interface KnowledgeContextSnapshot {
  readonly instrument: MarketInstrument;
  readonly analysisAt: string;
  readonly technicalTimeframe: string | null;
  readonly missingStages: readonly ContextSourceStage[];
  readonly staleStages: readonly ContextSourceStage[];
}

export interface SituationClassification {
  readonly direction: SituationDirection;
  readonly participation: SituationParticipation;
  readonly evidenceAlignment: EvidenceAlignment;
  readonly dataCoverage: DataCoverage;
  readonly knowledgeRetrieval: KnowledgeRetrievalStatus;
}

export interface KnowledgeContextResult {
  readonly version: 'KCE-1.0';
  readonly analyzedAt: string;
  readonly availability: ContextAvailability;
  readonly snapshot: KnowledgeContextSnapshot;
  readonly situation: SituationClassification;
  readonly evidence: readonly ContextEvidence[];
  readonly relationships: readonly EvidenceRelationship[];
  readonly retrieval: KnowledgeRetrievalResult;
  readonly warnings: readonly string[];
  readonly limitations: readonly string[];
}
