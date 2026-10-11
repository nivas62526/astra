/**
 * ASTRA 006H-S — Inference Safety Gate
 *
 * Final gate before returning evidence.
 * Checks all required preconditions passed before producing InferenceSuccess.
 *
 * Only if all required gates pass:
 *   artifact valid? ✓
 *   model approved? ✓
 *   versions compatible? ✓
 *   snapshot valid? ✓
 *   features valid? ✓
 *   preprocessing valid? ✓
 *   prediction valid? ✓
 *   provenance complete? ✓
 *   → InferenceSuccess
 */

// ---------------------------------------------------------------------------
// Safety Gate input
// ---------------------------------------------------------------------------

export interface InferenceSafetyChecks {
  readonly artifactValid: boolean;
  readonly modelApproved: boolean;
  readonly versionsCompatible: boolean;
  readonly snapshotValid: boolean;
  readonly featuresValid: boolean;
  readonly preprocessingValid: boolean;
  readonly predictionValid: boolean;
  readonly provenanceComplete: boolean;
}

// ---------------------------------------------------------------------------
// Safety Gate result
// ---------------------------------------------------------------------------

export interface InferenceSafetyResult {
  readonly safe: boolean;
  readonly failedChecks: readonly string[];
}

// ---------------------------------------------------------------------------
// Inference Safety Gate
// ---------------------------------------------------------------------------

export class InferenceSafetyGate {
  /**
   * Run the final safety check before returning evidence.
   *
   * All checks must pass for inference to be considered safe.
   */
  check(checks: InferenceSafetyChecks): InferenceSafetyResult {
    const failedChecks: string[] = [];

    if (!checks.artifactValid) {
      failedChecks.push('artifactValid: FAILED');
    }

    if (!checks.modelApproved) {
      failedChecks.push('modelApproved: FAILED');
    }

    if (!checks.versionsCompatible) {
      failedChecks.push('versionsCompatible: FAILED');
    }

    if (!checks.snapshotValid) {
      failedChecks.push('snapshotValid: FAILED');
    }

    if (!checks.featuresValid) {
      failedChecks.push('featuresValid: FAILED');
    }

    if (!checks.preprocessingValid) {
      failedChecks.push('preprocessingValid: FAILED');
    }

    if (!checks.predictionValid) {
      failedChecks.push('predictionValid: FAILED');
    }

    if (!checks.provenanceComplete) {
      failedChecks.push('provenanceComplete: FAILED');
    }

    return Object.freeze({
      safe: failedChecks.length === 0,
      failedChecks: Object.freeze(failedChecks),
    });
  }
}
