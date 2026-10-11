import {
  AstraDecision,
  DECISION_MODEL_CONTRACT_VERSION,
  DECISION_MODEL_SCHEMA_VERSION,
} from './decision-model.types';
import { EvidenceNormalizer } from './evidence-normalizer';
import { SignalFusionService } from './signal-fusion.service';
import { ConflictResolutionService } from './conflict-resolution.service';
import { ConfidenceEngine } from './confidence-engine';
import { ScenarioEngine } from './scenario-engine';
import { RiskUncertaintyEngine } from './risk-engine';
import { DecisionStateEngine } from './decision-state-engine';
import { HistoricalCalibrationService } from './historical-calibration.service';
import {
  DecisionPipelineInput,
  DecisionPipelineResult,
  DecisionIntegrityError,
} from './decision-pipeline.types';

// ---------------------------------------------------------------------------
// Decision Pipeline — orchestrates 006E-B through 006E-I
// ---------------------------------------------------------------------------

export class DecisionPipeline {
  private readonly normalizer = new EvidenceNormalizer();
  private readonly fusion = new SignalFusionService();
  private readonly conflict = new ConflictResolutionService();
  private readonly confidence = new ConfidenceEngine();
  private readonly scenarios = new ScenarioEngine();
  private readonly riskUncertainty = new RiskUncertaintyEngine();
  private readonly decisionState = new DecisionStateEngine();
  private readonly historicalCalibration =
    new HistoricalCalibrationService();

  /**
   * Execute the full decision intelligence pipeline.
   *
   *   B  Normalize evidence
   *   C  Fuse signals
   *   D  Resolve conflicts
   *   E  Calculate confidence
   *   F  Generate scenarios
   *   G  Assess risk + uncertainty
   *   H  Determine decision state
   *   I  Historical calibration
   *   →  Compose AstraDecision
   *   →  Integrity Gate
   */
  execute(input: DecisionPipelineInput): DecisionPipelineResult {
    // -------------------------------------------------------------------
    // B — Normalize
    // -------------------------------------------------------------------
    const normalized = this.normalizer.normalizeMany(
      input.rawEvidence,
    );
    const evidence = normalized.map((r) => r.evidence);

    // -------------------------------------------------------------------
    // C — Fusion
    // -------------------------------------------------------------------
    const fusionResult = this.fusion.fuse(evidence);

    // -------------------------------------------------------------------
    // D — Conflict resolution
    // -------------------------------------------------------------------
    const contradictions = this.conflict.resolve(evidence);

    // -------------------------------------------------------------------
    // E — Confidence
    // -------------------------------------------------------------------
    const confidenceResult = this.confidence.calculate({
      evidence,
      fusion: fusionResult,
      contradictions,
    });

    // -------------------------------------------------------------------
    // F — Scenarios
    // -------------------------------------------------------------------
    const scenarioResult = this.scenarios.evaluate({
      evidence,
      fusion: fusionResult,
      contradictions,
      confidence: confidenceResult,
    });

    // -------------------------------------------------------------------
    // G — Risk + Uncertainty
    // -------------------------------------------------------------------
    const riskResult = this.riskUncertainty.evaluate({
      evidence,
      fusion: fusionResult,
      contradictions,
      confidence: confidenceResult,
      scenarios: scenarioResult,
      riskContext: input.riskContext,
    });

    // -------------------------------------------------------------------
    // H — Decision State
    // -------------------------------------------------------------------
    const stateResult = this.decisionState.evaluate({
      fusion: fusionResult,
      confidence: confidenceResult,
      scenarios: scenarioResult,
      riskUncertainty: riskResult,
    });

    // -------------------------------------------------------------------
    // I — Historical Calibration
    // -------------------------------------------------------------------
    const calibrationResult = this.historicalCalibration.calibrate({
      currentDirection: fusionResult.direction,
      currentRegime: input.currentRegime,
      currentTimeframe: input.currentTimeframe,
      historicalMatches: input.historicalMatches,
    });

    // -------------------------------------------------------------------
    // Compose AstraDecision
    // -------------------------------------------------------------------
    const decision: AstraDecision = Object.freeze({
      contractVersion: DECISION_MODEL_CONTRACT_VERSION,
      schemaVersion: DECISION_MODEL_SCHEMA_VERSION,

      decisionState: stateResult.decisionState,
      direction: stateResult.direction,
      strength: stateResult.strength,

      confidence: confidenceResult.confidence,

      evidence: Object.freeze([...evidence]),
      contradictions: Object.freeze([...contradictions]),
      scenarios: scenarioResult.scenarios,

      risk: riskResult.risk,
      uncertainty: riskResult.uncertainty,

      keyLevels: Object.freeze(input.keyLevels),

      provenance: Object.freeze({
        modelVersion: DECISION_MODEL_CONTRACT_VERSION,
        contractVersion: DECISION_MODEL_CONTRACT_VERSION,
        observationId: input.provenance.observationId,
        patternSnapshotVersion:
          input.provenance.patternSnapshotVersion,
        featureVectorVersion:
          input.provenance.featureVectorVersion,
        historicalMemoryVersion:
          input.provenance.historicalMemoryVersion,
        generatedAt: new Date().toISOString(),
        sourceSystems: input.provenance.sourceSystems,
      }),
    });

    // -------------------------------------------------------------------
    // Integrity Gate
    // -------------------------------------------------------------------
    const violations = this.validateIntegrity(decision);
    const integrityValid = violations.length === 0;

    return Object.freeze({
      decision,
      integrityValid,
      integrityViolations: Object.freeze(violations),
      historicalCalibration: calibrationResult,
    });
  }

  // =========================================================================
  // Decision Integrity Gate
  // =========================================================================

  /**
   * Validate all invariants on the final AstraDecision.
   * Returns an array of violation descriptions.  Empty = valid.
   */
  private validateIntegrity(
    decision: AstraDecision,
  ): string[] {
    const violations: string[] = [];

    // --- Numerical bounds ---
    if (!this.isValidScore(decision.confidence)) {
      violations.push('confidence out of [0,1] or non-finite');
    }
    if (!this.isValidScore(decision.risk.score)) {
      violations.push('risk.score out of [0,1] or non-finite');
    }
    if (!this.isValidScore(decision.uncertainty.score)) {
      violations.push(
        'uncertainty.score out of [0,1] or non-finite',
      );
    }

    // --- Scenario likelihoods ---
    for (const scenario of decision.scenarios) {
      if (!this.isValidScore(scenario.likelihood)) {
        violations.push(
          `scenario ${scenario.id}: likelihood out of [0,1] or non-finite`,
        );
      }
    }

    // --- Contradiction severities ---
    for (const c of decision.contradictions) {
      if (!this.isValidScore(c.severity)) {
        violations.push(
          `contradiction ${c.id}: severity out of [0,1] or non-finite`,
        );
      }
    }

    // --- Direction valid ---
    const validDirections = [
      'BULLISH',
      'BEARISH',
      'NEUTRAL',
      'UNKNOWN',
    ];
    if (!validDirections.includes(decision.direction)) {
      violations.push(
        `invalid direction: ${decision.direction}`,
      );
    }

    // --- Decision state valid ---
    const validStates = [
      'INSUFFICIENT_EVIDENCE',
      'CONFLICTED',
      'NEUTRAL',
      'BULLISH',
      'BEARISH',
      'HIGH_CONVICTION_BULLISH',
      'HIGH_CONVICTION_BEARISH',
    ];
    if (!validStates.includes(decision.decisionState)) {
      violations.push(
        `invalid decisionState: ${decision.decisionState}`,
      );
    }

    // --- State/direction compatibility ---
    if (
      decision.decisionState === 'HIGH_CONVICTION_BULLISH' &&
      decision.direction !== 'BULLISH'
    ) {
      violations.push(
        'HIGH_CONVICTION_BULLISH requires BULLISH direction',
      );
    }
    if (
      decision.decisionState === 'HIGH_CONVICTION_BEARISH' &&
      decision.direction !== 'BEARISH'
    ) {
      violations.push(
        'HIGH_CONVICTION_BEARISH requires BEARISH direction',
      );
    }
    if (
      decision.decisionState === 'INSUFFICIENT_EVIDENCE' &&
      decision.direction !== 'UNKNOWN'
    ) {
      violations.push(
        'INSUFFICIENT_EVIDENCE requires UNKNOWN direction',
      );
    }

    // --- Versions ---
    if (
      decision.contractVersion !==
      DECISION_MODEL_CONTRACT_VERSION
    ) {
      violations.push('contractVersion mismatch');
    }
    if (
      decision.schemaVersion !==
      DECISION_MODEL_SCHEMA_VERSION
    ) {
      violations.push('schemaVersion mismatch');
    }

    // --- Provenance ---
    if (!decision.provenance.generatedAt) {
      violations.push('provenance.generatedAt missing');
    }

    // --- Risk level valid ---
    const validRiskLevels = [
      'LOW',
      'MODERATE',
      'HIGH',
      'EXTREME',
      'UNKNOWN',
    ];
    if (!validRiskLevels.includes(decision.risk.level)) {
      violations.push(
        `invalid risk.level: ${decision.risk.level}`,
      );
    }

    // --- Uncertainty level valid ---
    if (
      !validRiskLevels.includes(decision.uncertainty.level)
    ) {
      violations.push(
        `invalid uncertainty.level: ${decision.uncertainty.level}`,
      );
    }

    // --- NaN / Infinity sweep on evidence ---
    for (const e of decision.evidence) {
      if (
        !this.isValidScore(e.strength) ||
        !this.isValidScore(e.confidence) ||
        !this.isValidScore(e.reliability) ||
        !this.isValidScore(e.dataQuality)
      ) {
        violations.push(
          `evidence ${e.id}: contains non-finite score`,
        );
      }
    }

    return violations;
  }

  private isValidScore(value: number): boolean {
    return (
      Number.isFinite(value) && value >= 0 && value <= 1
    );
  }
}
