import type { DataQualityResult, MarketSnapshot } from '../domain/market.types';
import type { HistoricalSimilarityIntelligenceResult } from '../historical-similarity/historical-similarity.types';
import type { TechnicalIntelligenceResult } from '../technical/orchestration/technical-intelligence.types';
import type { FibonacciIntelligenceResult } from '../technical/fibonacci/intelligence/fibonacci-intelligence.types';

export type LiquidityStructureStatus = 'SUCCESS' | 'DEGRADED' | 'FAILED';
export type LiquidityStructureBias = 'BULLISH' | 'BEARISH' | 'RANGE' | 'MIXED';
export type LiquiditySwingType = 'HIGH' | 'LOW';
export type LiquiditySwingLabel = 'HH' | 'HL' | 'LH' | 'LL' | 'NONE';
export type LiquiditySwingState = 'CONFIRMED' | 'UNCONFIRMED';
export type LiquidityAreaType = 'EQUAL_HIGHS' | 'EQUAL_LOWS';
export type LiquidityZoneLifecycle =
  'ACTIVE' | 'TESTED' | 'BROKEN' | 'ARCHIVED';

export interface LiquidityStructureConfiguration {
  readonly leftBars?: number;
  readonly rightBars?: number;
  /** Percentage fallback when no instrument tick size was supplied. */
  readonly equalityTolerancePercentage?: number;
  /** A close must exceed a level by this percentage to be a confirmed break. */
  readonly closeBufferPercentage?: number;
}

export interface LiquidityStructureRequest {
  readonly requestId: string;
  readonly snapshot: MarketSnapshot;
  readonly technicalIntelligence: TechnicalIntelligenceResult;
  readonly dataQuality?: DataQualityResult | null;
  readonly historicalSimilarity?: HistoricalSimilarityIntelligenceResult | null;
  /** Optional existing Fibonacci output; Stage 14 never recomputes it. */
  readonly fibonacci?: FibonacciIntelligenceResult | null;
  /** Defaults to the last candle. Only observations at or before this time are used. */
  readonly asOf?: string;
  readonly tickSize?: number;
  readonly configuration?: LiquidityStructureConfiguration;
}

/** Options accepted by MIS; the coordinator supplies validated upstream inputs. */
export type LiquidityStructureOptions = Pick<
  LiquidityStructureRequest,
  'asOf' | 'tickSize' | 'configuration' | 'fibonacci'
>;

export interface LiquidityStructureSwing {
  readonly id: string;
  readonly type: LiquiditySwingType;
  readonly label: LiquiditySwingLabel;
  readonly price: number;
  readonly pivotTime: string;
  readonly confirmedAt: string | null;
  readonly state: LiquiditySwingState;
  readonly source: 'FIBONACCI_SWING_ENGINE';
}

export interface LiquidityStructureEvent {
  readonly id: string;
  readonly type: 'BOS' | 'CHOCH' | 'WICK_CROSS';
  readonly direction: 'BULLISH' | 'BEARISH';
  readonly level: number;
  readonly triggerTime: string;
  readonly triggerClose: number;
  readonly confirmed: boolean;
  readonly referenceSwingId: string;
  readonly ruleVersion: 'LMSE-1.0';
}

export interface LiquidityZone {
  readonly id: string;
  readonly type: 'SUPPORT' | 'RESISTANCE' | 'MIXED';
  readonly lower: number;
  readonly upper: number;
  readonly center: number;
  readonly lifecycle: LiquidityZoneLifecycle;
  readonly touchCount: number;
  /** A ranking aid only; it is not a probability a zone will hold. */
  readonly score: number;
  readonly sources: readonly ('SUPPORT_RESISTANCE' | 'FIBONACCI')[];
  readonly sharedDependency: 'NORMALIZED_CANDLES';
}

export interface PotentialLiquidityArea {
  readonly id: string;
  readonly type: LiquidityAreaType;
  readonly lower: number;
  readonly upper: number;
  readonly swingIds: readonly string[];
  readonly tolerance: number;
  readonly caveat: string;
}

export interface BreakoutCandidate {
  readonly id: string;
  readonly direction: 'BULLISH' | 'BEARISH';
  readonly level: number;
  readonly triggerTime: string;
  readonly closeBeyondLevelPercentage: number;
  readonly confirmed: boolean;
  readonly volumeConfirmation: 'CONFIRMED' | 'UNAVAILABLE' | 'NOT_CONFIRMED';
}

export interface SweepCandidate {
  readonly id: string;
  readonly direction: 'BULLISH' | 'BEARISH';
  readonly level: number;
  readonly triggerTime: string;
  readonly rule: 'CROSS_AND_CLOSE_BACK';
  readonly caveat: string;
}

export interface LiquidityStructureEvidence {
  readonly id: string;
  readonly source: 'TECHNICAL_STRUCTURE' | 'SUPPORT_RESISTANCE' | 'FIBONACCI';
  readonly timestamp: string;
  readonly summary: string;
  readonly sharedDependency: 'NORMALIZED_CANDLES';
}

export interface LiquidityStructureResult {
  readonly version: 'LMSE-1.0';
  readonly analyzedAt: string;
  readonly status: LiquidityStructureStatus;
  readonly structureSummary: {
    readonly bias: LiquidityStructureBias;
    readonly explanation: string;
    readonly references: readonly string[];
  };
  readonly swingPoints: readonly LiquidityStructureSwing[];
  readonly structureEvents: readonly LiquidityStructureEvent[];
  readonly zones: readonly LiquidityZone[];
  readonly potentialLiquidityAreas: readonly PotentialLiquidityArea[];
  readonly breakoutCandidates: readonly BreakoutCandidate[];
  readonly sweepCandidates: readonly SweepCandidate[];
  readonly evidence: readonly LiquidityStructureEvidence[];
  readonly limitations: readonly string[];
  readonly provenance: {
    readonly requestId: string;
    readonly instrument: MarketSnapshot['instrument'];
    readonly interval: MarketSnapshot['interval'];
    readonly asOf: string | null;
    readonly source: string;
    readonly algorithmVersion: 'LMSE-1.0';
  };
}
