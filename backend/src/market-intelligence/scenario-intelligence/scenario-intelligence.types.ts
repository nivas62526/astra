import type { MarketInstrument } from '../domain/market.types';
import type { EvidenceFusionResult } from '../evidence-fusion/evidence-fusion.types';
import type { HistoricalSimilarityIntelligenceResult } from '../historical-similarity/historical-similarity.types';
import type { KnowledgeContextResult } from '../knowledge-context/knowledge-context.types';
import type { LiquidityStructureResult } from '../liquidity-structure/liquidity-structure.types';
import type { MarketRegimeResult } from '../market-regime/market-regime-detection.service';
import type { RiskStateUpdate } from '../risk-intelligence/risk-intelligence.types';
import type { TechnicalIntelligenceResult } from '../technical/orchestration/technical-intelligence.types';

export type ScenarioGenerationMode = 'FULL_REASSESSMENT' | 'RAPID_UPDATE';
export type ScenarioHorizon = 'INTRADAY' | 'SHORT_TERM' | 'MEDIUM_TERM';
export type ScenarioAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
export type ScenarioFamily =
  'UPSIDE' | 'RANGE_BOUND' | 'DOWNSIDE' | 'ADVERSE_SHOCK';
export type ScenarioStatus =
  'ACTIVE' | 'CONDITIONAL' | 'INVALIDATED' | 'INSUFFICIENT_EVIDENCE';

export interface ScenarioIntelligenceOptions {
  readonly horizon?: ScenarioHorizon;
}

export interface ScenarioIntelligenceRequest {
  readonly requestId: string;
  readonly instrument: MarketInstrument;
  /** Point-in-time cutoff. No evidence after this timestamp is eligible. */
  readonly asOf: string;
  readonly mode?: ScenarioGenerationMode;
  readonly eventId?: string;
  readonly eventTime?: string;
  readonly horizon?: ScenarioHorizon;
  readonly regime: MarketRegimeResult | null;
  readonly technical: TechnicalIntelligenceResult | null;
  readonly knowledgeContext: KnowledgeContextResult | null;
  readonly historicalSimilarity: HistoricalSimilarityIntelligenceResult | null;
  readonly liquidityStructure: LiquidityStructureResult | null;
  readonly evidenceFusion: EvidenceFusionResult | null;
  readonly riskIntelligence: RiskStateUpdate | null;
}

export interface ScenarioEvidenceReference {
  readonly evidenceId: string;
  readonly sourceFamily: string;
  readonly sourceReference: string;
}

export interface MarketScenario {
  readonly scenarioId: string;
  readonly instrumentId: string;
  readonly asOf: string;
  readonly horizon: ScenarioHorizon;
  readonly family: ScenarioFamily;
  readonly status: ScenarioStatus;
  readonly assumptions: readonly string[];
  readonly triggers: readonly string[];
  readonly invalidationConditions: readonly string[];
  readonly structuralLevelReferences: readonly string[];
  readonly supportingEvidence: readonly ScenarioEvidenceReference[];
  readonly opposingEvidence: readonly ScenarioEvidenceReference[];
  readonly riskConstraintIds: readonly string[];
  /** Deliberately absent until a validated range model is integrated. */
  readonly expectedOutcome: null;
  /** Deliberately absent until Stage 18 supplies a calibrated probability model. */
  readonly probability: null;
  readonly probabilityModelVersion: null;
  readonly limitations: readonly string[];
  readonly methodologyVersion: 'SIE-1.0';
}

export interface ScenarioIntelligenceResult {
  readonly version: 'SIE-1.0';
  readonly scenarioSetId: string;
  readonly requestId: string;
  readonly instrumentId: string;
  readonly asOf: string;
  readonly mode: ScenarioGenerationMode;
  readonly horizon: ScenarioHorizon;
  readonly availability: ScenarioAvailability;
  readonly scenarios: readonly MarketScenario[];
  readonly excludedEvidence: readonly {
    readonly evidenceId: string;
    readonly reason: string;
  }[];
  readonly warnings: readonly string[];
  readonly limitations: readonly string[];
  readonly methodologyVersion: 'SIE-1.0';
  readonly superseded: boolean;
  readonly supersededByEventId: string | null;
  readonly provenance: readonly string[];
}
