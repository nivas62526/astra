export type ProposalSide = 'LONG' | 'SHORT';
export type ProposalExecutionMode = 'PAPER' | 'LIVE';
export type ProposalStatus = 'VALIDATED' | 'REJECTED';
export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'EXTREME';

export type RiskCheckSeverity = 'ERROR' | 'WARNING' | 'INFO';

export interface RiskCheck {
  code: string;
  passed: boolean;
  severity: RiskCheckSeverity;
  reason: string;
}

export interface TradeRiskDecision {
  status: ProposalStatus;
  riskScore: number;
  riskLevel: RiskLevel;
  checks: RiskCheck[];
  blockingReasons: string[];
  warnings: string[];
  maxLoss: number;
  rewardRiskRatio: number;
  executionMode: ProposalExecutionMode;
  executionEnabled: boolean;
  liveExecutionBlockedReason: string | null;
  marketHours: {
    open: boolean;
    asOfIst: string;
  };
  validatedAt: string;
  policyVersion: 'TRADE-RISK-1.0';
}

export interface TradeRiskPolicy {
  version: 'TRADE-RISK-1.0';
  maxRiskPerTradeInr: number;
  maxQuantity: number;
  minConfidence: number;
  minRewardRiskRatio: number;
  maxDataAgeMinutes: number;
  duplicateWindowMinutes: number;
  marketHoursIst: '09:15-15:30';
  liveExecutionEnabled: false;
  liveExecutionBlockedReason: string;
}

export interface TradeRiskContext {
  latestClose: number;
  trendDirection: 'UP' | 'DOWN' | 'FLAT';
  dataQualityValid: boolean;
  dataQualityScore: number;
  dataAgeMinutes: number;
  marketOpen: boolean;
  duplicateExists: boolean;
}
