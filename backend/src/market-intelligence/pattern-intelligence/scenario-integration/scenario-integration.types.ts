/**
 * ASTRA 006J — Scenario Engine Integration Contract v1.0
 *
 * 006J is the integration bridge between 006I (Historical Pattern Similarity)
 * and 006E (Decision Intelligence / Scenario Engine).
 *
 * 006J MUST:
 *   - Validate 006I results before any pipeline injection
 *   - Gate on compatibility (versions, timeframe, symbol, asset)
 *   - Enforce temporal safety and leakage prevention
 *   - Map 006I matches → HistoricalMatch[] for 006E calibration
 *   - Assemble DecisionPipelineInput and execute 006E
 *   - Isolate 006I failure from pipeline failure
 *   - Produce complete provenance
 *   - Be deterministic (same input → same output)
 *
 * 006J MUST NOT:
 *   - Re-implement similarity scoring (owned by 006I)
 *   - Re-implement scenario mathematics (owned by 006E ScenarioEngine)
 *   - Manufacture market direction when 006I is unavailable
 *   - Modify frozen 006A–006I contracts
 *   - Produce BUY/SELL instructions
 *   - Run a second Qdrant client
 *
 * Frozen upstream contracts:
 *   006A-1.0          Pattern Feature Contract
 *   006A-VECTOR-1     Feature vector version
 *   006B-SNAPSHOT-1   Pattern Snapshot version
 *   006C-1.0          Historical Pattern Memory
 *   006E-1.0          Decision Intelligence
 *   006I-1.0          Historical Similarity
 */

import {
  DecisionPipelineResult,
  DecisionPipelineInput,
} from '../decision/decision-pipeline.types';

import {
  RawEvidenceInput,
} from '../decision/evidence-normalization.types';

import {
  HistoricalMatch,
} from '../decision/historical-calibration.types';

import {
  DecisionKeyLevels,
  DecisionProvenance,
} from '../decision/decision-model.types';

import {
  RiskContext,
} from '../decision/risk-engine.types';

import {
  HistoricalSimilarityResult,
  HistoricalSimilarityEvidence,
  SIMILARITY_CONTRACT_VERSION,
} from '../similarity/similarity.types';

import {
  DECISION_MODEL_CONTRACT_VERSION,
} from '../decision/decision-model.types';

// ---------------------------------------------------------------------------
// 006J Contract versions
// ---------------------------------------------------------------------------

export const INTEGRATION_CONTRACT_VERSION = '006J-1.0';
export const INTEGRATION_SCHEMA_VERSION   = '006J-SCHEMA-1';
export const INTEGRATION_RESULT_VERSION   = '006J-RESULT-1';

// ---------------------------------------------------------------------------
// Upstream version references (read-only — frozen by upstream contracts)
// ---------------------------------------------------------------------------

/** 006E decision contract this integration targets. */
export const INTEGRATION_REQUIRED_DECISION_VERSION    = DECISION_MODEL_CONTRACT_VERSION;

/** 006I similarity contract required for historical evidence. */
export const INTEGRATION_REQUIRED_SIMILARITY_VERSION  = SIMILARITY_CONTRACT_VERSION;

/** Evidence category injected into the 006E pipeline. */
export const INTEGRATION_HISTORICAL_EVIDENCE_CATEGORY = 'HISTORICAL' as const;

/** Source tag injected into the 006E pipeline for historical evidence. */
export const INTEGRATION_HISTORICAL_EVIDENCE_SOURCE   = 'ASTRA_006I_HISTORICAL_SIMILARITY' as const;

// ---------------------------------------------------------------------------
// Integration status
// ---------------------------------------------------------------------------

export const INTEGRATION_STATUSES = [
  'SUCCESS',          // 006J + 006E executed successfully
  'DEGRADED',         // 006E executed but 006I evidence was unavailable/rejected
  'REJECTED',         // Integration input itself is invalid
  'PIPELINE_FAILED',  // 006E pipeline threw or returned invalid integrity
] as const;

export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];

// ---------------------------------------------------------------------------
// Failure codes
// ---------------------------------------------------------------------------

export const INTEGRATION_FAILURE_CODES = [
  // Input validation
  'SNAPSHOT_INVALID',
  'EVIDENCE_INVALID',
  'REQUEST_INVALID',

  // Compatibility
  'SIMILARITY_VERSION_INCOMPATIBLE',
  'DECISION_VERSION_INCOMPATIBLE',
  'TIMEFRAME_MISMATCH',
  'SYMBOL_MISMATCH',
  'ASSET_MISMATCH',
  'CURRENCY_MISMATCH',

  // Safety / leakage
  'LEAKAGE_DETECTED',
  'SELF_MATCH_DETECTED',
  'FUTURE_EVIDENCE_DETECTED',

  // 006I result issues
  'SIMILARITY_UNAVAILABLE',
  'SIMILARITY_REJECTED',
  'SIMILARITY_RESULT_NULL',
  'HISTORICAL_EVIDENCE_INVALID',

  // 006J adapter issues
  'MATCH_ADAPTER_FAILED',
  'EVIDENCE_ADAPTER_FAILED',

  // 006E pipeline issues
  'PIPELINE_INTEGRITY_FAILED',
  'PIPELINE_EXECUTION_FAILED',
] as const;

export type IntegrationFailureCode = (typeof INTEGRATION_FAILURE_CODES)[number];

// ---------------------------------------------------------------------------
// Integration failure record
// ---------------------------------------------------------------------------

export interface IntegrationFailure {
  readonly code: IntegrationFailureCode;
  readonly message: string;
  readonly stage: string;
  readonly recoverable: boolean;
}

// ---------------------------------------------------------------------------
// Historical context — what 006J extracts from 006I before injection
// ---------------------------------------------------------------------------

export interface IntegrationHistoricalContext {
  /** The raw 006I result, preserved for provenance. */
  readonly similarityResult: HistoricalSimilarityResult | null;

  /**
   * The historical evidence extracted from 006I, ready as RawEvidenceInput
   * for EvidenceNormalizer. Null if 006I was unavailable or rejected.
   */
  readonly evidenceInput: RawEvidenceInput | null;

  /**
   * Historical matches mapped to 006E's HistoricalMatch[] format
   * for the HistoricalCalibrationService. Empty array if unavailable.
   */
  readonly historicalMatches: readonly HistoricalMatch[];

  /** Number of 006I matches used. */
  readonly matchCount: number;

  /** Whether historical evidence was successfully injected. */
  readonly injected: boolean;

  /** Reason for non-injection, if applicable. */
  readonly skipReason: string | null;
}

// ---------------------------------------------------------------------------
// Integration provenance
// ---------------------------------------------------------------------------

export interface IntegrationProvenance {
  readonly integrationContractVersion: typeof INTEGRATION_CONTRACT_VERSION;
  readonly integrationSchemaVersion:   typeof INTEGRATION_SCHEMA_VERSION;
  readonly decisionContractVersion:    string;
  readonly similarityContractVersion:  string;

  readonly requestId: string;
  readonly integrationId: string;
  readonly generatedAt: string;

  readonly currentTimeframe: string;
  readonly currentRegime: string;

  readonly historicalInjected: boolean;
  readonly historicalMatchCount: number;
  readonly historicalObservationIds: readonly string[];
  readonly historicalEvidenceQuality: string;

  readonly similarityStatus: string;
  readonly integrationStatus: IntegrationStatus;

  readonly latencyMs: number;
}

// ---------------------------------------------------------------------------
// Integration request — the 006J entry point
// ---------------------------------------------------------------------------

export interface ScenarioIntegrationRequest {
  /**
   * The complete 006I result for the current market snapshot.
   * May be null if 006I was not executed (e.g., memory not yet populated).
   * 006J handles null gracefully — the pipeline continues without history.
   */
  readonly similarityResult: HistoricalSimilarityResult | null;

  /**
   * Evidence from non-historical sources (technical, model, pattern, etc.)
   * to be combined with historical evidence before 006E execution.
   */
  readonly existingEvidence: readonly RawEvidenceInput[];

  /** Current market regime for calibration. */
  readonly currentRegime: string;

  /** Current timeframe — must match 006I timeframe when history is present. */
  readonly currentTimeframe: string;

  /** Key price levels for the decision. */
  readonly keyLevels: DecisionKeyLevels;

  /** External risk context flags. */
  readonly riskContext: RiskContext;

  /** Provenance metadata (minus auto-generated fields). */
  readonly provenance: Omit<DecisionProvenance, 'modelVersion' | 'contractVersion' | 'generatedAt'>;

  /** Unique ID for this integration request. */
  readonly requestId: string;

  /** ISO-8601 timestamp of this request. */
  readonly requestedAt: string;
}

// ---------------------------------------------------------------------------
// Integration result — the 006J output
// ---------------------------------------------------------------------------

export interface ScenarioIntegrationResult {
  readonly success: boolean;
  readonly status: IntegrationStatus;

  /** UUID for this integration run. */
  readonly integrationId: string;

  readonly requestId: string;

  /**
   * The final AstraDecision from 006E.
   * Populated on SUCCESS or DEGRADED.
   * Null on REJECTED or PIPELINE_FAILED.
   */
  readonly pipelineResult: DecisionPipelineResult | null;

  /**
   * Historical context assembled by 006J.
   * Always populated so callers can audit what historical contribution was made.
   */
  readonly historicalContext: IntegrationHistoricalContext;

  /** Provenance chain: request → 006I → 006J → 006E. */
  readonly provenance: IntegrationProvenance;

  /** All failures, separated from main result. */
  readonly failures: readonly IntegrationFailure[];

  readonly latencyMs: number;
  readonly timestamp: string;
}
