import type {
  DataQualityResult,
  MarketInstrument,
} from '../domain/market.types';
import type { EvidenceFusionResult } from '../evidence-fusion/evidence-fusion.types';
import type { HistoricalSimilarityIntelligenceResult } from '../historical-similarity/historical-similarity.types';
import type { LiquidityStructureResult } from '../liquidity-structure/liquidity-structure.types';
import type { MarketRegimeResult } from '../market-regime/market-regime-detection.service';
import type { TechnicalIntelligenceResult } from '../technical/orchestration/technical-intelligence.types';

export type RiskUpdateKind =
  | 'PRICE_CANDLE'
  | 'LIQUIDITY'
  | 'DATA_QUALITY'
  | 'EVENT'
  | 'STRUCTURE'
  | 'EVIDENCE'
  | 'FULL_REASSESSMENT';
export type RiskFactorLevel = 'NORMAL' | 'ELEVATED' | 'SEVERE' | 'UNKNOWN';
export type RiskChangeType =
  | 'NEW_RISK'
  | 'RISK_ESCALATED'
  | 'RISK_RECOVERED'
  | 'RISK_PERSISTING'
  | 'RISK_BECAME_UNKNOWN';
export type RiskAssessmentStatus =
  | 'ACCEPTABLE_WITHIN_POLICY'
  | 'ELEVATED'
  | 'SEVERE'
  | 'INSUFFICIENT_DATA'
  | 'BLOCKED';
export type RiskCompleteness = 'FAST_PARTIAL' | 'FULL' | 'DEGRADED';

export interface RiskEvent {
  readonly eventId: string;
  readonly eventTime: string;
  readonly sequence?: number;
  readonly kind: RiskUpdateKind;
  readonly reason: string;
  readonly verified?: boolean;
}

export interface RiskFactor {
  readonly factorId:
    | 'VOLATILITY'
    | 'LIQUIDITY'
    | 'DATA_QUALITY'
    | 'EVIDENCE_CONFLICT'
    | 'STRUCTURE'
    | 'HISTORICAL'
    | 'EVENT';
  readonly level: RiskFactorLevel;
  readonly score: number | null;
  readonly dependencyKeys: readonly string[];
  readonly sourceReferences: readonly string[];
  readonly reason: string;
}

export interface RiskIntelligenceRequest {
  readonly requestId: string;
  readonly instrument: MarketInstrument;
  readonly asOf: string;
  readonly event: RiskEvent;
  readonly dataQuality: DataQualityResult | null;
  readonly technical: TechnicalIntelligenceResult | null;
  readonly regime: MarketRegimeResult | null;
  readonly evidenceFusion: EvidenceFusionResult | null;
  readonly liquidityStructure: LiquidityStructureResult | null;
  readonly historicalSimilarity: HistoricalSimilarityIntelligenceResult | null;
}

export interface RiskStateUpdate {
  readonly version: 'RIE-2.0';
  readonly assessmentId: string;
  readonly requestId: string;
  readonly instrumentId: string;
  readonly eventId: string;
  readonly eventTime: string;
  readonly assessedAt: string;
  readonly asOf: string;
  readonly inputVersion: number;
  readonly assessmentVersion: number;
  readonly methodologyVersion: 'RIE-2.0';
  readonly policyVersion: 'RIE-POLICY-1.0';
  readonly completeness: RiskCompleteness;
  readonly status: RiskAssessmentStatus;
  readonly overallLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'EXTREME' | 'UNKNOWN';
  readonly factors: readonly RiskFactor[];
  readonly changedFactors: readonly {
    readonly factorId: RiskFactor['factorId'];
    readonly previousLevel: RiskFactorLevel | null;
    readonly currentLevel: RiskFactorLevel;
    readonly changeType: RiskChangeType;
    readonly reason: string;
    readonly sourceReferences: readonly string[];
  }[];
  readonly hardRiskFlags: readonly string[];
  readonly blockingReasons: readonly string[];
  readonly pendingFactors: readonly string[];
  readonly unknownFactors: readonly string[];
  readonly scenarioConstraints: readonly string[];
  readonly calculationLatencyMs: number;
  readonly provenance: readonly string[];
}
