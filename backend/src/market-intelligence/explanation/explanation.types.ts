import type { ConfidenceCalibrationResult } from '../confidence-calibration/confidence-calibration.types';
import type { EvidenceFusionResult } from '../evidence-fusion/evidence-fusion.types';
import type { MarketRegimeResult } from '../market-regime/market-regime-detection.service';
import type { RiskStateUpdate } from '../risk-intelligence/risk-intelligence.types';
import type { ScenarioIntelligenceResult } from '../scenario-intelligence/scenario-intelligence.types';

export type ExplanationClaimType =
  'OBSERVED_FACT' | 'INTERPRETATION' | 'SCENARIO' | 'RISK_WARNING';
export type ClaimVerificationStatus =
  'VERIFIED' | 'SUPPORTED_INTERPRETATION' | 'REJECTED';

export interface ExplanationRequest {
  readonly requestId: string;
  readonly instrumentId: string;
  readonly asOf: string;
  readonly regime: MarketRegimeResult | null;
  readonly evidenceFusion: EvidenceFusionResult | null;
  readonly riskIntelligence: RiskStateUpdate | null;
  readonly scenarioIntelligence: ScenarioIntelligenceResult | null;
  readonly confidenceCalibration: ConfidenceCalibrationResult | null;
}

export interface ExplanationClaim {
  readonly claimId: string;
  readonly type: ExplanationClaimType;
  readonly text: string;
  readonly sourceReferences: readonly string[];
  readonly asOf: string;
  readonly limitations: readonly string[];
  readonly verificationStatus: ClaimVerificationStatus;
}

export interface ExplanationResult {
  readonly version: 'AERE-1.0';
  readonly explanationId: string;
  readonly requestId: string;
  readonly instrumentId: string;
  readonly asOf: string;
  readonly status: 'COMPLETE' | 'DEGRADED';
  readonly mode: 'DETERMINISTIC_FALLBACK';
  readonly claims: readonly ExplanationClaim[];
  readonly summary: string;
  readonly warnings: readonly string[];
  readonly limitations: readonly string[];
  readonly methodologyVersion: 'AERE-1.0';
}
