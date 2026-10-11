export const DECISION_MODEL_CONTRACT_VERSION = '006E-1.0';
export const DECISION_MODEL_SCHEMA_VERSION = '006E-SCHEMA-1';

export type DecisionState =
  | 'INSUFFICIENT_EVIDENCE'
  | 'CONFLICTED'
  | 'NEUTRAL'
  | 'BULLISH'
  | 'BEARISH'
  | 'HIGH_CONVICTION_BULLISH'
  | 'HIGH_CONVICTION_BEARISH';

export type DecisionDirection =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL'
  | 'UNKNOWN';

export type DecisionStrength =
  | 'NONE'
  | 'WEAK'
  | 'MODERATE'
  | 'STRONG'
  | 'EXTREME';

export type EvidenceCategory =
  | 'TECHNICAL'
  | 'PATTERN'
  | 'REGIME'
  | 'HISTORICAL'
  | 'CONTEXTUAL'
  | 'MARKET_STRUCTURE'
  | 'MULTI_TIMEFRAME'
  | 'DATA_QUALITY';

export type EvidenceDirection =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL'
  | 'UNKNOWN';

export type RiskLevel =
  | 'LOW'
  | 'MODERATE'
  | 'HIGH'
  | 'EXTREME'
  | 'UNKNOWN';

export type UncertaintyLevel =
  | 'LOW'
  | 'MODERATE'
  | 'HIGH'
  | 'EXTREME'
  | 'UNKNOWN';

export interface EvidenceSignal {
  readonly id: string;
  readonly source: string;
  readonly category: EvidenceCategory;
  readonly direction: EvidenceDirection;
  readonly strength: number;
  readonly confidence: number;
  readonly reliability: number;
  readonly dataQuality: number;
  readonly timestamp: string;
  readonly timeframe: string;
  readonly provenance: string;
}

export interface DecisionContradiction {
  readonly id: string;
  readonly bullishEvidenceIds: readonly string[];
  readonly bearishEvidenceIds: readonly string[];
  readonly severity: number;
  readonly explanation: string;
}

export interface DecisionScenario {
  readonly id: string;
  readonly direction: DecisionDirection;
  readonly likelihood: number;
  readonly trigger: string;
  readonly confirmation: string;
  readonly targetZone: string | null;
  readonly invalidation: string | null;
  readonly supportingEvidenceIds: readonly string[];
  readonly conflictingEvidenceIds: readonly string[];
}

export interface DecisionRisk {
  readonly level: RiskLevel;
  readonly score: number;
  readonly factors: readonly string[];

  readonly highVolatility: boolean;
  readonly lowLiquidity: boolean;
  readonly conflictingSignals: boolean;
  readonly insufficientHistory: boolean;
  readonly staleData: boolean;
  readonly missingFeatures: boolean;
  readonly regimeTransition: boolean;
  readonly eventRisk: boolean;
}

export interface DecisionUncertainty {
  readonly level: UncertaintyLevel;
  readonly score: number;
  readonly factors: readonly string[];
}

export interface DecisionKeyLevels {
  readonly support: readonly number[];
  readonly resistance: readonly number[];
  readonly invalidation: number | null;
  readonly confirmation: number | null;
}

export interface DecisionProvenance {
  readonly modelVersion: string;
  readonly contractVersion: string;

  readonly observationId: string | null;
  readonly patternSnapshotVersion: string | null;
  readonly featureVectorVersion: string | null;
  readonly historicalMemoryVersion: string | null;

  readonly generatedAt: string;
  readonly sourceSystems: readonly string[];
}

export interface AstraDecision {
  readonly contractVersion: string;
  readonly schemaVersion: string;

  readonly decisionState: DecisionState;
  readonly direction: DecisionDirection;
  readonly strength: DecisionStrength;

  readonly confidence: number;

  readonly evidence: readonly EvidenceSignal[];
  readonly contradictions: readonly DecisionContradiction[];
  readonly scenarios: readonly DecisionScenario[];

  readonly risk: DecisionRisk;
  readonly uncertainty: DecisionUncertainty;

  readonly keyLevels: DecisionKeyLevels;

  readonly provenance: DecisionProvenance;
}
