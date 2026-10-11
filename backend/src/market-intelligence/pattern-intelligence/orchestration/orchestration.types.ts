/**
 * ASTRA 006K — Production Pattern Intelligence Orchestration Contract v1.0
 *
 * 006K is the production runtime conductor for the Pattern Intelligence
 * pipeline. It coordinates 006B, 006H, 006I, and 006J in the correct order,
 * manages stage failures, enforces integrity, and produces one reliable
 * final result.
 *
 * 006K MUST:
 *   - Accept a pre-built PatternObservation (006B output)
 *   - Orchestrate 006H Inference and 006I Historical Similarity
 *   - Feed combined evidence into 006J Scenario Integration
 *   - Validate pipeline integrity before returning
 *   - Isolate individual stage failures (DEGRADED, not FAILED)
 *   - Preserve full provenance across all stages
 *   - Be deterministic: same input → same decision content
 *
 * 006K MUST NOT:
 *   - Recalculate features (owned by 006A/006B)
 *   - Run model training or evaluation (offline — 006F/006G)
 *   - Recalculate similarity scores (owned by 006I)
 *   - Generate scenarios (owned by 006E via 006J)
 *   - Produce BUY/SELL authority
 *   - Modify frozen upstream contracts
 *
 * Pipeline:
 *   PatternObservation (006B)
 *     → 006H Inference  ─┐
 *     → 006I Similarity  ┤→ 006J Integration → AstraDecision (006E)
 *
 * Frozen upstream contract versions:
 *   006A-1.0         Pattern Feature Contract
 *   006A-VECTOR-1    Feature vector version
 *   006B-SNAPSHOT-1  Pattern Snapshot
 *   006C-1.0         Historical Pattern Memory
 *   006E-1.0         Decision Intelligence
 *   006H-1.0         Inference
 *   006I-1.0         Historical Similarity
 *   006J-1.0         Scenario Integration
 */

import { PatternObservation } from '../features/pattern-feature.types';
import { InferenceOrchestratorDependencies } from '../inference/engines/inference-orchestrator';
import { RawEvidenceInput }    from '../decision/evidence-normalization.types';
import { DecisionKeyLevels }   from '../decision/decision-model.types';
import { RiskContext }         from '../decision/risk-engine.types';
import { DecisionProvenance }  from '../decision/decision-model.types';
import { ScenarioIntegrationResult } from '../scenario-integration/scenario-integration.types';

import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PATTERN_SNAPSHOT_VERSION,
} from '../features/pattern-feature.types';
import { PATTERN_MEMORY_CONTRACT_VERSION }  from '../memory/pattern-memory.types';
import { INFERENCE_CONTRACT_VERSION }       from '../inference/inference.types';
import { SIMILARITY_CONTRACT_VERSION }      from '../similarity/similarity.types';
import { INTEGRATION_CONTRACT_VERSION }     from '../scenario-integration/scenario-integration.types';
import { DECISION_MODEL_CONTRACT_VERSION }  from '../decision/decision-model.types';

// ---------------------------------------------------------------------------
// 006K Contract versions
// ---------------------------------------------------------------------------

export const ORCHESTRATION_CONTRACT_VERSION = '006K-1.0';
export const ORCHESTRATION_SCHEMA_VERSION   = '006K-SCHEMA-1';
export const ORCHESTRATION_RESULT_VERSION   = '006K-RESULT-1';

// ---------------------------------------------------------------------------
// Upstream version pinning (read-only)
// ---------------------------------------------------------------------------

export const ORCHESTRATION_REQUIRED_FEATURE_CONTRACT  = PATTERN_FEATURE_CONTRACT_VERSION;
export const ORCHESTRATION_REQUIRED_VECTOR_VERSION     = PATTERN_FEATURE_VECTOR_VERSION;
export const ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION   = PATTERN_SNAPSHOT_VERSION;
export const ORCHESTRATION_REQUIRED_MEMORY_VERSION     = PATTERN_MEMORY_CONTRACT_VERSION;
export const ORCHESTRATION_REQUIRED_INFERENCE_VERSION  = INFERENCE_CONTRACT_VERSION;
export const ORCHESTRATION_REQUIRED_SIMILARITY_VERSION = SIMILARITY_CONTRACT_VERSION;
export const ORCHESTRATION_REQUIRED_INTEGRATION_VERSION = INTEGRATION_CONTRACT_VERSION;
export const ORCHESTRATION_REQUIRED_DECISION_VERSION   = DECISION_MODEL_CONTRACT_VERSION;

// ---------------------------------------------------------------------------
// Stage names
// ---------------------------------------------------------------------------

export const ORCHESTRATION_STAGES = [
  'INPUT_VALIDATION',
  'FEATURE_EXTRACTION',
  'INFERENCE',
  'HISTORICAL_SIMILARITY',
  'SCENARIO_INTEGRATION',
  'INTEGRITY',
] as const;

export type OrchestrationStage = (typeof ORCHESTRATION_STAGES)[number];

// ---------------------------------------------------------------------------
// Stage status
// ---------------------------------------------------------------------------

export const ORCHESTRATION_STAGE_STATUSES = [
  'PENDING',
  'RUNNING',
  'SUCCESS',
  'DEGRADED',   // ran but with recoverable failures
  'SKIPPED',    // intentionally not executed
  'FAILED',     // non-recoverable failure in this stage
] as const;

export type OrchestrationStageStatus = (typeof ORCHESTRATION_STAGE_STATUSES)[number];

// ---------------------------------------------------------------------------
// Pipeline status
// ---------------------------------------------------------------------------

export const ORCHESTRATION_STATUSES = [
  'SUCCESS',          // all critical stages passed, full decision produced
  'DEGRADED',         // optional stage(s) failed, decision still produced
  'REJECTED',         // request invalid — pipeline not executed
  'PIPELINE_FAILED',  // 006E integrity gate or fatal exception
] as const;

export type OrchestrationStatus = (typeof ORCHESTRATION_STATUSES)[number];

// ---------------------------------------------------------------------------
// Failure codes
// ---------------------------------------------------------------------------

export const ORCHESTRATION_FAILURE_CODES = [
  // Input / validation
  'REQUEST_INVALID',
  'SNAPSHOT_INVALID',
  'SNAPSHOT_VERSION_INCOMPATIBLE',

  // Stage failures
  'FEATURE_EXTRACTION_FAILED',
  'INFERENCE_UNAVAILABLE',
  'INFERENCE_FAILED',
  'SIMILARITY_UNAVAILABLE',
  'SIMILARITY_FAILED',
  'INTEGRATION_FAILED',
  'INTEGRATION_REJECTED',

  // Pipeline-level
  'PIPELINE_INTEGRITY_FAILED',
  'PIPELINE_EXECUTION_FAILED',
] as const;

export type OrchestrationFailureCode = (typeof ORCHESTRATION_FAILURE_CODES)[number];

// ---------------------------------------------------------------------------
// Failure record
// ---------------------------------------------------------------------------

export interface OrchestrationFailure {
  readonly code: OrchestrationFailureCode;
  readonly message: string;
  readonly stage: OrchestrationStage | 'UNKNOWN';
  readonly recoverable: boolean;
}

// ---------------------------------------------------------------------------
// Stage execution record
// ---------------------------------------------------------------------------

export interface OrchestrationStageRecord {
  readonly stage: OrchestrationStage;
  readonly status: OrchestrationStageStatus;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly latencyMs: number;
  readonly failureCode: OrchestrationFailureCode | null;
  readonly failureMessage: string | null;
}

// ---------------------------------------------------------------------------
// Orchestration provenance
// ---------------------------------------------------------------------------

export interface OrchestrationProvenance {
  readonly orchestrationContractVersion: typeof ORCHESTRATION_CONTRACT_VERSION;
  readonly orchestrationSchemaVersion:   typeof ORCHESTRATION_SCHEMA_VERSION;

  // Upstream version trace
  readonly featureContractVersion:  string;
  readonly snapshotVersion:         string;
  readonly inferenceVersion:        string;
  readonly similarityVersion:       string;
  readonly integrationVersion:      string;
  readonly decisionVersion:         string;

  // Request identity
  readonly orchestrationId:  string;
  readonly requestId:        string;
  readonly observationId:    string;
  readonly generatedAt:      string;

  // Symbol/market context
  readonly symbol:      string;
  readonly exchange:    string;
  readonly timeframe:   string;
  readonly currentRegime: string;

  // Stage statuses
  readonly stages: readonly OrchestrationStageRecord[];

  // Evidence summary
  readonly inferenceInjected:    boolean;
  readonly similarityInjected:   boolean;
  readonly totalEvidenceCount:   number;
  readonly historicalMatchCount: number;

  // Final status
  readonly status:    OrchestrationStatus;
  readonly latencyMs: number;
}

// ---------------------------------------------------------------------------
// 006K Request — the public entry point
// ---------------------------------------------------------------------------

export interface OrchestrationRequest {
  /**
   * Pre-built 006B PatternObservation.
   * 006K validates this but does NOT rebuild it.
   */
  readonly snapshot: PatternObservation;

  /**
   * Additional non-inference, non-historical evidence
   * (e.g., technical analysis signals) to feed into 006J.
   * May be empty.
   */
  readonly additionalEvidence: readonly RawEvidenceInput[];

  /**
   * 006H inference dependencies (model registry, artifacts).
   * 006K does not own model resolution — the caller provides this.
   */
  readonly inferenceDeps: InferenceOrchestratorDependencies;

  /** 006H source tag for provenance. */
  readonly inferenceSource: string;

  /** Evaluation version from 006G artifact (for 006H provenance). */
  readonly evaluationVersion: string;

  /** Model version for 006H. */
  readonly modelVersion: string;

  /** Artifact version for 006H. */
  readonly artifactVersion: string;

  /** Current market regime (feeds 006J → 006E calibration). */
  readonly currentRegime: string;

  /** Key price levels (feeds 006J → 006E). */
  readonly keyLevels: DecisionKeyLevels;

  /** External risk context (feeds 006J → 006E). */
  readonly riskContext: RiskContext;

  /** Source systems for provenance. */
  readonly sourceSystems: readonly string[];

  /**
   * Observation ID for this snapshot.
   * Used for provenance, self-exclusion in 006I, and 006H inference tracking.
   */
  readonly observationId: string;

  /** Unique request ID. */
  readonly requestId: string;

  /** ISO-8601 timestamp of this request. */
  readonly requestedAt: string;
}

// ---------------------------------------------------------------------------
// 006K Result — the final orchestrated output
// ---------------------------------------------------------------------------

export interface OrchestrationResult {
  readonly success: boolean;
  readonly status:  OrchestrationStatus;

  /** UUID for this orchestration run. */
  readonly orchestrationId: string;

  readonly requestId:    string;
  readonly observationId: string;

  /**
   * The final 006J integration result, containing the AstraDecision.
   * Populated on SUCCESS or DEGRADED.
   * Null on REJECTED or PIPELINE_FAILED.
   */
  readonly integrationResult: ScenarioIntegrationResult | null;

  /** Convenience accessor — the AstraDecision from 006E via 006J. */
  readonly decision: ScenarioIntegrationResult['pipelineResult'] extends null
    ? null
    : NonNullable<ScenarioIntegrationResult['pipelineResult']>['decision'] | null;

  /** All failures across all stages. */
  readonly failures: readonly OrchestrationFailure[];

  /** Full provenance chain. */
  readonly provenance: OrchestrationProvenance;

  readonly latencyMs: number;
  readonly timestamp: string;
}
