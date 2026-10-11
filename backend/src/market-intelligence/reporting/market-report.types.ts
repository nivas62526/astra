import type { ConfidenceCalibrationResult } from '../confidence-calibration/confidence-calibration.types';
import type { EvidenceFusionResult } from '../evidence-fusion/evidence-fusion.types';
import type { ExplanationResult } from '../explanation/explanation.types';
import type { MarketInstrument } from '../domain/market.types';
import type { RiskStateUpdate } from '../risk-intelligence/risk-intelligence.types';
import type { ScenarioIntelligenceResult } from '../scenario-intelligence/scenario-intelligence.types';

export interface MarketReportRequest {
  readonly requestId: string;
  readonly instrument: MarketInstrument;
  readonly asOf: string;
  readonly evidenceFusion: EvidenceFusionResult | null;
  readonly riskIntelligence: RiskStateUpdate | null;
  readonly scenarioIntelligence: ScenarioIntelligenceResult | null;
  readonly confidenceCalibration: ConfidenceCalibrationResult | null;
  readonly explanation: ExplanationResult | null;
}

export interface MarketReport {
  readonly version: 'MRDE-1.0';
  readonly reportId: string;
  readonly requestId: string;
  readonly instrumentId: string;
  readonly reportVersion: number;
  readonly asOf: string;
  readonly status: 'COMPLETE' | 'DEGRADED' | 'BLOCKED' | 'SUPERSEDED';
  readonly completeness: {
    readonly includedStages: readonly string[];
    readonly missingStages: readonly string[];
    readonly failedStages: readonly string[];
  };
  readonly hardRiskFlags: readonly string[];
  readonly unresolvedConflicts: readonly string[];
  readonly dataLimitations: readonly string[];
  readonly sourceResultVersions: readonly {
    readonly stage: string;
    readonly resultId: string;
    readonly version: string;
    readonly asOf: string;
  }[];
  readonly methodologyVersions: Readonly<Record<string, string>>;
  readonly explanation: ExplanationResult | null;
  readonly delivery: {
    readonly status: 'ASSEMBLED';
    readonly duplicate: boolean;
  };
}
