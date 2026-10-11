import type { EvidenceFusionResult } from '../evidence-fusion/evidence-fusion.types';
import type { KnowledgeContextResult } from '../knowledge-context/knowledge-context.types';
import type { MarketRegimeResult } from '../market-regime/market-regime-detection.service';
import type { RiskStateUpdate } from '../risk-intelligence/risk-intelligence.types';
import type { ScenarioIntelligenceResult } from '../scenario-intelligence/scenario-intelligence.types';

export type CalibrationStatus =
  | 'CALIBRATED'
  | 'PROVISIONAL'
  | 'NOT_CALIBRATED'
  | 'INSUFFICIENT_DATA'
  | 'OUT_OF_DISTRIBUTION';
export type ClaimConfidence = 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT';
export type ConfidenceClaimType =
  | 'DATA_FRESHNESS'
  | 'MARKET_REGIME'
  | 'EVIDENCE_INTERPRETATION'
  | 'RISK_STATE'
  | 'SCENARIO_SET';

export interface ConfidenceCalibrationRequest {
  readonly requestId: string;
  readonly instrumentId: string;
  readonly asOf: string;
  readonly regime: MarketRegimeResult | null;
  readonly knowledgeContext: KnowledgeContextResult | null;
  readonly evidenceFusion: EvidenceFusionResult | null;
  readonly riskIntelligence: RiskStateUpdate | null;
  readonly scenarioIntelligence: ScenarioIntelligenceResult | null;
}

export interface ConfidenceClaim {
  readonly claimId: string;
  readonly type: ConfidenceClaimType;
  readonly confidence: ClaimConfidence;
  readonly calibrationStatus: CalibrationStatus;
  readonly supportingReferences: readonly string[];
  readonly contradictoryReferences: readonly string[];
  readonly limitations: readonly string[];
  /** Not a probability and intentionally null without a calibrated event model. */
  readonly probability: null;
}

export interface ConfidenceCalibrationResult {
  readonly version: 'CCE-1.0';
  readonly assessmentId: string;
  readonly requestId: string;
  readonly instrumentId: string;
  readonly asOf: string;
  readonly status: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
  readonly calibrationStatus: CalibrationStatus;
  readonly claims: readonly ConfidenceClaim[];
  readonly warnings: readonly string[];
  readonly limitations: readonly string[];
  readonly methodologyVersion: 'CCE-1.0';
}
