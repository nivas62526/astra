import {
  EvidenceDirection,
  EvidenceSignal,
} from './decision-model.types';
import {
  EvidenceNormalizationResult,
  RawEvidenceInput,
} from './evidence-normalization.types';

export class EvidenceNormalizer {
  normalize(input: RawEvidenceInput): EvidenceNormalizationResult {
    const issues: string[] = [];

    const strength = this.normalizeScore(
      input.strength,
      'strength',
      issues,
    );

    const confidence = this.normalizeScore(
      input.confidence,
      'confidence',
      issues,
    );

    const reliability = this.normalizeScore(
      input.reliability,
      'reliability',
      issues,
    );

    const dataQuality = this.normalizeScore(
      input.dataQuality,
      'dataQuality',
      issues,
    );

    const direction = this.normalizeDirection(
      input.direction,
      issues,
    );

    const evidence: EvidenceSignal = {
      id: input.id,
      source: input.source,
      category: input.category,
      direction,
      strength,
      confidence,
      reliability,
      dataQuality,
      timestamp: input.timestamp,
      timeframe: input.timeframe,
      provenance: input.provenance,
    };

    return Object.freeze({
      evidence: Object.freeze(evidence),
      normalized: issues.length === 0,
      issues: Object.freeze(issues),
    });
  }

  normalizeMany(
    inputs: readonly RawEvidenceInput[],
  ): readonly EvidenceNormalizationResult[] {
    return Object.freeze(
      inputs.map((input) => this.normalize(input)),
    );
  }

  private normalizeScore(
    value: number,
    field: string,
    issues: string[],
  ): number {
    if (!Number.isFinite(value)) {
      issues.push(`${field}:NON_FINITE`);
      return 0;
    }

    if (value < 0) {
      issues.push(`${field}:CLAMPED_LOW`);
      return 0;
    }

    if (value > 1) {
      issues.push(`${field}:CLAMPED_HIGH`);
      return 1;
    }

    return value;
  }

  private normalizeDirection(
    direction: EvidenceDirection,
    issues: string[],
  ): EvidenceDirection {
    const validDirections: readonly EvidenceDirection[] = [
      'BULLISH',
      'BEARISH',
      'NEUTRAL',
      'UNKNOWN',
    ];

    if (validDirections.includes(direction)) {
      return direction;
    }

    issues.push('direction:UNKNOWN');
    return 'UNKNOWN';
  }
}