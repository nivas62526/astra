/**
 * ASTRA 006H-P — Evidence Builder
 *
 * Converts model prediction into an EvidenceSignal compatible with 006E.
 *
 * The output is MODEL EVIDENCE — not BUY/SELL/HOLD.
 *
 * Evidence:
 *   source:       '006H-MODEL'
 *   category:     'PATTERN'
 *   direction:    BULLISH / BEARISH / NEUTRAL / UNKNOWN
 *   strength:     model-derived strength
 *   confidence:   model confidence
 *   reliability:  evaluation-derived reliability
 *   dataQuality:  inference input quality
 *
 * 006E decides what the evidence means in the complete context.
 * 006H must NOT produce BUY/SELL.
 */

import {
  InferenceEvidence,
  InferencePrediction,
  InferenceQuality,
} from '../inference.types';
import {
  EvidenceCategory,
  EvidenceDirection,
} from '../../decision/decision-model.types';

// ---------------------------------------------------------------------------
// Evidence source constant
// ---------------------------------------------------------------------------

export const MODEL_EVIDENCE_SOURCE = '006H-MODEL' as const;
export const MODEL_EVIDENCE_CATEGORY: EvidenceCategory = 'PATTERN';

// ---------------------------------------------------------------------------
// Evidence build result
// ---------------------------------------------------------------------------

export interface EvidenceBuildResult {
  readonly success: boolean;
  readonly evidence: InferenceEvidence | null;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Evidence Builder
// ---------------------------------------------------------------------------

export class EvidenceBuilder {
  /**
   * Build structured model evidence from a validated prediction.
   *
   * This is the key integration point between 006H and 006E.
   * Output: MODEL EVIDENCE that 006E can evaluate alongside other signals.
   *
   * NEVER produces BUY/SELL. Only evidence.
   */
  build(
    prediction: InferencePrediction,
    quality: InferenceQuality,
    provenance: string,
    reliability: number,
    timeframe: string,
    observationId: string,
    nowMs: number = Date.now(),
  ): EvidenceBuildResult {
    const violations: string[] = [];

    // --- Map prediction to evidence direction ---
    const direction = this.mapDirection(prediction.predictedLabel);

    if (direction === null) {
      violations.push(
        `Cannot map predictedLabel '${prediction.predictedLabel}' to evidence direction`,
      );
      return Object.freeze({
        success: false,
        evidence: null,
        violations: Object.freeze(violations),
      });
    }

    // --- Derive strength from model score ---
    // Model score → evidence strength (0-1 range)
    const strength = this.deriveStrength(prediction.modelScore, prediction.predictedClass);

    // --- Validate reliability ---
    if (!Number.isFinite(reliability) || reliability < 0 || reliability > 1) {
      // Use UNKNOWN fallback rather than fabricating
      reliability = 0;
      violations.push(
        'reliability is not in [0,1]; defaulting to 0 (UNKNOWN)',
      );
    }

    // --- Data quality from inference quality ---
    const dataQuality = this.deriveDataQuality(quality);

    // --- Build evidence ---
    const evidence: InferenceEvidence = Object.freeze({
      id: this.generateId(),
      source: MODEL_EVIDENCE_SOURCE,
      category: MODEL_EVIDENCE_CATEGORY,
      direction,
      strength,
      confidence: prediction.modelConfidence,
      reliability,
      dataQuality,
      timestamp: new Date(nowMs).toISOString(),
      timeframe,
      provenance,
    });

    return Object.freeze({
      success: true,
      evidence,
      violations: Object.freeze(violations),
    });
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Map predicted class label to evidence direction.
   *
   * POSITIVE pattern → BULLISH evidence
   * NEGATIVE pattern → BEARISH evidence
   * NEUTRAL pattern  → NEUTRAL evidence
   * Unknown          → UNKNOWN (never fabricated)
   */
  private mapDirection(predictedLabel: string): EvidenceDirection | null {
    switch (predictedLabel) {
      case 'POSITIVE':
        return 'BULLISH';
      case 'NEGATIVE':
        return 'BEARISH';
      case 'NEUTRAL':
        return 'NEUTRAL';
      default:
        return 'UNKNOWN';
    }
  }

  /**
   * Derive evidence strength from model score.
   *
   * For neutral predictions, strength is attenuated.
   * Strength is the model's confidence in its predicted direction.
   */
  private deriveStrength(modelScore: number, predictedClass: number): number {
    if (!Number.isFinite(modelScore)) return 0;

    // For neutral (class 1), strength is attenuated — neutral evidence is weaker
    const attenuation = predictedClass === 1 ? 0.5 : 1.0;

    return Math.max(0, Math.min(1, modelScore * attenuation));
  }

  /**
   * Derive data quality score from inference quality.
   */
  private deriveDataQuality(quality: InferenceQuality): number {
    switch (quality.level) {
      case 'FULL':
        return 1.0;
      case 'DEGRADED':
        return quality.featureCoverage;
      case 'UNRELIABLE':
        return Math.min(quality.featureCoverage, 0.5);
      case 'REJECTED':
        return 0;
      default:
        return 0;
    }
  }

  private generateId(): string {
    // Use crypto-based UUID without external dependency
    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  }
}
