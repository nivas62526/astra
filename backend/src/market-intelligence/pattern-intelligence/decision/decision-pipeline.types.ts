import {
  AstraDecision,
  DecisionKeyLevels,
  DecisionProvenance,
  DECISION_MODEL_CONTRACT_VERSION,
  DECISION_MODEL_SCHEMA_VERSION,
} from './decision-model.types';
import { RawEvidenceInput } from './evidence-normalization.types';
import { RiskContext } from './risk-engine.types';
import {
  HistoricalCalibrationResult,
  HistoricalMatch,
} from './historical-calibration.types';

// ---------------------------------------------------------------------------
// Pipeline input — everything needed to produce an AstraDecision
// ---------------------------------------------------------------------------

export interface DecisionPipelineInput {
  /** Raw evidence from upstream systems. */
  readonly rawEvidence: readonly RawEvidenceInput[];

  /** External risk context flags. */
  readonly riskContext: RiskContext;

  /** Historical matches from 006C pattern memory. */
  readonly historicalMatches: readonly HistoricalMatch[];

  /** Current market regime identifier. */
  readonly currentRegime: string;

  /** Current timeframe. */
  readonly currentTimeframe: string;

  /** Key price levels from technical analysis. */
  readonly keyLevels: DecisionKeyLevels;

  /** Provenance metadata. */
  readonly provenance: Omit<DecisionProvenance, 'modelVersion' | 'contractVersion' | 'generatedAt'>;
}

// ---------------------------------------------------------------------------
// Pipeline result — enriched AstraDecision + metadata
// ---------------------------------------------------------------------------

export interface DecisionPipelineResult {
  /** The final validated decision. */
  readonly decision: AstraDecision;

  /** Whether the integrity gate passed. */
  readonly integrityValid: boolean;

  /** Integrity violations, if any. */
  readonly integrityViolations: readonly string[];

  /** Historical calibration result for provenance. */
  readonly historicalCalibration: HistoricalCalibrationResult;
}

// ---------------------------------------------------------------------------
// Integrity violation — thrown by the gate when decision is invalid
// ---------------------------------------------------------------------------

export class DecisionIntegrityError extends Error {
  constructor(
    public readonly violations: readonly string[],
  ) {
    super(
      `Decision integrity failed: ${violations.join('; ')}`,
    );
    this.name = 'DecisionIntegrityError';
  }
}
