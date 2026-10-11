/**
 * ASTRA 006G-T — Evaluation Artifact Builder
 * ASTRA 006G-U — Evaluation Registry
 * ASTRA 006G-V — Approval / Rejection Gate
 *
 * 006G-T: Builds self-describing evaluation artifacts with integrity hashes.
 *         Version: 006G-ARTIFACT-1
 *
 * 006G-U: Maintains model evaluation lifecycle.
 *         EVALUATED ≠ APPROVED — these are distinct states.
 *         The 006F model registry and 006G evaluation registry are
 *         logically separated.
 *
 * 006G-V: The final gate that receives EvaluationArtifact + AcceptanceResult
 *         and returns EvaluationDecision. Only APPROVED makes the model
 *         eligible for 006H. No automatic promotion.
 *
 * MANDATORY RULE:
 *   006G must NEVER silently perform COMPLETED → APPROVED.
 *   The approval transition must be EXPLICIT and AUDITABLE.
 */

import {
  EVALUATION_CONTRACT_VERSION,
  EVALUATION_ARTIFACT_VERSION,
  EvaluationArtifact,
  EvaluationArtifactMetadata,
  EvaluationConfiguration,
  EvaluationRegistryEntry,
  EvaluationRegistryStatus,
  EvaluationPipelineResult,
  EvaluationStatus,
  EvaluationFailureReason,
  AcceptanceDecision,
  AcceptanceResult,
  ClassificationMetrics,
  WalkForwardResult,
  CalibrationResult,
  ThresholdResult,
  ErrorAnalysis,
  RegimeEvaluation,
  TimeframeEvaluation,
  SymbolEvaluation,
  StabilityAnalysis,
  OverfittingAnalysis,
  LeakageCheckResult,
  BaselineResult,
  StatisticalReliability,
} from '../evaluation.types';

// ---------------------------------------------------------------------------
// 006G-T — Evaluation Artifact Builder
// ---------------------------------------------------------------------------

export class EvaluationArtifactBuilder {
  /**
   * Build a complete, self-describing evaluation artifact.
   *
   * The artifact captures every evaluation dimension plus metadata,
   * configuration, and an integrity hash.
   */
  build(input: ArtifactBuildInput): EvaluationArtifact {
    const metadata: EvaluationArtifactMetadata = Object.freeze({
      evaluationId: input.evaluationId,
      evaluationVersion: EVALUATION_CONTRACT_VERSION,
      artifactVersion: EVALUATION_ARTIFACT_VERSION,
      modelVersion: input.modelVersion,
      datasetVersion: input.datasetVersion,
      featureVocabularyVersion: input.featureVocabularyVersion,
      configuration: input.configuration,
      createdAt: new Date().toISOString(),
    });

    // Build artifact without hash first
    const artifactWithoutHash = {
      metadata,
      metrics: input.metrics,
      walkForward: input.walkForward,
      calibration: input.calibration,
      thresholds: input.thresholds,
      errorAnalysis: input.errorAnalysis,
      regimeEvaluation: input.regimeEvaluation,
      timeframeEvaluation: input.timeframeEvaluation,
      symbolEvaluation: input.symbolEvaluation,
      stability: input.stability,
      overfitting: input.overfitting,
      leakage: input.leakage,
      baseline: input.baseline,
      statistical: input.statistical,
      acceptance: input.acceptance,
    };

    // Calculate integrity hash
    const integrityHash = this.calculateHash(artifactWithoutHash);

    return Object.freeze({
      ...artifactWithoutHash,
      integrityHash,
    });
  }

  /**
   * Verify an evaluation artifact's integrity hash.
   */
  verifyIntegrity(artifact: EvaluationArtifact): boolean {
    const expected = this.calculateHash({
      metadata: artifact.metadata,
      metrics: artifact.metrics,
      walkForward: artifact.walkForward,
      calibration: artifact.calibration,
      thresholds: artifact.thresholds,
      errorAnalysis: artifact.errorAnalysis,
      regimeEvaluation: artifact.regimeEvaluation,
      timeframeEvaluation: artifact.timeframeEvaluation,
      symbolEvaluation: artifact.symbolEvaluation,
      stability: artifact.stability,
      overfitting: artifact.overfitting,
      leakage: artifact.leakage,
      baseline: artifact.baseline,
      statistical: artifact.statistical,
      acceptance: artifact.acceptance,
    });

    return expected === artifact.integrityHash;
  }

  /**
   * FNV-1a hash for artifact integrity.
   * Same algorithm as 006F for consistency.
   */
  private calculateHash(
    content: Omit<EvaluationArtifact, 'integrityHash'>,
  ): string {
    const json = JSON.stringify(content);

    let hash = 0x811c9dc5;
    for (let i = 0; i < json.length; i++) {
      hash ^= json.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }

    return (hash >>> 0).toString(16).padStart(8, '0');
  }
}

// ---------------------------------------------------------------------------
// 006G-U — Evaluation Registry
// ---------------------------------------------------------------------------

export class EvaluationRegistry {
  private readonly entries = new Map<string, EvaluationRegistryEntry>();

  /**
   * Register a new evaluation.
   * Initial status: EVALUATION_PENDING
   */
  register(
    evaluationId: string,
    modelVersion: string,
  ): EvaluationRegistryEntry {
    if (this.entries.has(evaluationId)) {
      throw new Error(
        `Evaluation ${evaluationId} already registered`,
      );
    }

    const now = new Date().toISOString();

    const entry: EvaluationRegistryEntry = Object.freeze({
      evaluationId,
      modelVersion,
      status: 'EVALUATION_PENDING' as EvaluationRegistryStatus,
      decision: null,
      createdAt: now,
      updatedAt: now,
      artifactHash: '',
    });

    this.entries.set(evaluationId, entry);
    return entry;
  }

  /**
   * Update evaluation status.
   *
   * IMPORTANT: Status transitions are validated.
   * COMPLETED → APPROVED is NOT allowed directly.
   * Must go through: EVALUATING → EVALUATED → PASSED → APPROVED
   */
  updateStatus(
    evaluationId: string,
    newStatus: EvaluationRegistryStatus,
    decision?: AcceptanceDecision,
    artifactHash?: string,
  ): EvaluationRegistryEntry {
    const existing = this.entries.get(evaluationId);

    if (!existing) {
      throw new Error(
        `Evaluation ${evaluationId} not found in registry`,
      );
    }

    // Validate status transition
    this.validateTransition(existing.status, newStatus);

    const updated: EvaluationRegistryEntry = Object.freeze({
      ...existing,
      status: newStatus,
      decision: decision ?? existing.decision,
      updatedAt: new Date().toISOString(),
      artifactHash: artifactHash ?? existing.artifactHash,
    });

    this.entries.set(evaluationId, updated);
    return updated;
  }

  /**
   * Get evaluation by ID.
   */
  get(evaluationId: string): EvaluationRegistryEntry | null {
    return this.entries.get(evaluationId) ?? null;
  }

  /**
   * Get evaluations for a specific model version.
   */
  getByModel(modelVersion: string): readonly EvaluationRegistryEntry[] {
    return [...this.entries.values()].filter(
      (e) => e.modelVersion === modelVersion,
    );
  }

  /**
   * Get the latest approved evaluation for a model version.
   */
  getApproved(modelVersion: string): EvaluationRegistryEntry | null {
    const entries = this.getByModel(modelVersion);
    const approved = entries.filter((e) => e.status === 'APPROVED');

    if (approved.length === 0) return null;

    // Return most recent
    return approved.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )[0];
  }

  /**
   * List all entries.
   */
  list(): readonly EvaluationRegistryEntry[] {
    return [...this.entries.values()];
  }

  // =========================================================================
  // Status transition validation
  // =========================================================================

  private validateTransition(
    current: EvaluationRegistryStatus,
    target: EvaluationRegistryStatus,
  ): void {
    const allowed = VALID_TRANSITIONS[current];

    if (!allowed || !allowed.includes(target)) {
      throw new Error(
        `Invalid status transition: ${current} → ${target}`,
      );
    }
  }
}

/**
 * Valid status transitions.
 * EVALUATED ≠ APPROVED — the transition must be explicit.
 */
const VALID_TRANSITIONS: Record<
  EvaluationRegistryStatus,
  readonly EvaluationRegistryStatus[]
> = {
  EVALUATION_PENDING: ['EVALUATING', 'FAILED'],
  EVALUATING: ['EVALUATED', 'FAILED'],
  EVALUATED: ['PASSED', 'FAILED', 'REJECTED'],
  PASSED: ['APPROVED', 'REJECTED', 'SUPERSEDED'],
  FAILED: ['EVALUATION_PENDING'], // Allow retry
  APPROVED: ['SUPERSEDED', 'REJECTED'],
  REJECTED: ['EVALUATION_PENDING'], // Allow retry
  SUPERSEDED: [], // Terminal state
};

// ---------------------------------------------------------------------------
// 006G-V — Approval / Rejection Gate
// ---------------------------------------------------------------------------

export class ApprovalGate {
  /**
   * The final gate that converts AcceptanceResult into an EvaluationDecision.
   *
   * Only APPROVED makes the model eligible for 006H.
   *
   * This gate does NOT automatically promote.
   * It produces a structured decision with full audit trail.
   */
  decide(
    evaluationId: string,
    modelVersion: string,
    artifact: EvaluationArtifact,
    acceptance: AcceptanceResult,
  ): EvaluationDecision {
    // Verify artifact integrity
    const artifactBuilder = new EvaluationArtifactBuilder();
    const integrityValid = artifactBuilder.verifyIntegrity(artifact);

    if (!integrityValid) {
      return Object.freeze({
        evaluationId,
        modelVersion,
        status: 'REJECTED' as AcceptanceDecision,
        reasons: Object.freeze([
          'EVALUATION_ARTIFACT_INTEGRITY_FAILED',
        ]),
        failedCriteria: Object.freeze([
          'Evaluation artifact integrity hash mismatch',
        ]),
        warnings: Object.freeze([]),
        metricsSummary: Object.freeze({
          f1: artifact.metrics?.f1 ?? 0,
          balancedAccuracy: artifact.metrics?.balancedAccuracy ?? 0,
          sampleCount: artifact.metrics?.sampleCount ?? 0,
        }),
        artifactId: evaluationId,
        artifactHash: artifact.integrityHash,
        timestamp: new Date().toISOString(),
        evaluatorVersion: EVALUATION_CONTRACT_VERSION,
      });
    }

    // Build decision from acceptance result
    return Object.freeze({
      evaluationId,
      modelVersion,
      status: acceptance.decision,
      reasons: Object.freeze([
        ...acceptance.passedCriteria,
        ...acceptance.failedCriteria,
      ]),
      failedCriteria: Object.freeze([...acceptance.failedCriteria]),
      warnings: Object.freeze([...acceptance.warnings]),
      metricsSummary: Object.freeze({
        f1: artifact.metrics?.f1 ?? 0,
        balancedAccuracy: artifact.metrics?.balancedAccuracy ?? 0,
        sampleCount: artifact.metrics?.sampleCount ?? 0,
      }),
      artifactId: evaluationId,
      artifactHash: artifact.integrityHash,
      timestamp: new Date().toISOString(),
      evaluatorVersion: EVALUATION_CONTRACT_VERSION,
    });
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ArtifactBuildInput {
  readonly evaluationId: string;
  readonly modelVersion: string;
  readonly datasetVersion: string;
  readonly featureVocabularyVersion: string;
  readonly configuration: EvaluationConfiguration;
  readonly metrics: ClassificationMetrics;
  readonly walkForward: WalkForwardResult;
  readonly calibration: CalibrationResult;
  readonly thresholds: ThresholdResult;
  readonly errorAnalysis: ErrorAnalysis;
  readonly regimeEvaluation: RegimeEvaluation;
  readonly timeframeEvaluation: TimeframeEvaluation;
  readonly symbolEvaluation: SymbolEvaluation;
  readonly stability: StabilityAnalysis;
  readonly overfitting: OverfittingAnalysis;
  readonly leakage: LeakageCheckResult;
  readonly baseline: BaselineResult;
  readonly statistical: StatisticalReliability;
  readonly acceptance: AcceptanceResult;
}

export interface EvaluationDecision {
  readonly evaluationId: string;
  readonly modelVersion: string;
  readonly status: AcceptanceDecision;
  readonly reasons: readonly string[];
  readonly failedCriteria: readonly string[];
  readonly warnings: readonly string[];
  readonly metricsSummary: Readonly<{
    f1: number;
    balancedAccuracy: number;
    sampleCount: number;
  }>;
  readonly artifactId: string;
  readonly artifactHash: string;
  readonly timestamp: string;
  readonly evaluatorVersion: string;
}
