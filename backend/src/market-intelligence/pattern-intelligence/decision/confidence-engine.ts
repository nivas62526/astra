import {
  ConfidenceCalculationInput,
  ConfidenceCalculationResult,
} from './confidence-engine.types';

export class ConfidenceEngine {
  calculate(
    input: ConfidenceCalculationInput,
  ): ConfidenceCalculationResult {
    const evidenceQuality =
      this.calculateEvidenceQuality(
        input.evidence,
      );

    const directionalStrength =
      this.clamp(
        input.fusion.directionalStrength,
      );

    const baseConfidence =
      this.clamp(
        directionalStrength *
          evidenceQuality,
      );

    const conflictPenalty =
      this.calculateConflictPenalty(
        input.contradictions,
      );

    const confidence =
      this.clamp(
        baseConfidence *
          conflictPenalty,
      );

    return Object.freeze({
      confidence,
      baseConfidence,
      directionalStrength,
      conflictPenalty,
      evidenceQuality,
      evidenceCount: input.evidence.length,
    });
  }

  private calculateEvidenceQuality(
    evidence: readonly {
      readonly strength: number;
      readonly confidence: number;
      readonly reliability: number;
      readonly dataQuality: number;
    }[],
  ): number {
    if (evidence.length === 0) {
      return 0;
    }

    const totalStrength = evidence.reduce(
      (total, signal) =>
        total + this.clamp(signal.strength),
      0,
    );

    if (totalStrength === 0) {
      return 0;
    }

    const weightedQuality = evidence.reduce(
      (total, signal) =>
        total +
        this.clamp(signal.strength) *
          this.clamp(signal.confidence) *
          this.clamp(signal.reliability) *
          this.clamp(signal.dataQuality),
      0,
    );

    return this.clamp(
      weightedQuality / totalStrength,
    );
  }

  private calculateConflictPenalty(
    contradictions: readonly {
      readonly severity: number;
    }[],
  ): number {
    if (contradictions.length === 0) {
      return 1;
    }

    const maximumSeverity =
      contradictions.reduce(
        (maximum, contradiction) =>
          Math.max(
            maximum,
            this.clamp(
              contradiction.severity,
            ),
          ),
        0,
      );

    return this.clamp(
      1 - 0.5 * maximumSeverity,
    );
  }

  private clamp(value: number): number {
    if (!Number.isFinite(value)) {
      return 0;
    }

    return Math.max(
      0,
      Math.min(1, value),
    );
  }
}
