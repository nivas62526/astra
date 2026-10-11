/**
 * ASTRA 006I-F -- Vector Similarity Service
 *
 * Computes cosine similarity between two 55-feature vectors.
 *
 * All values are in [0, 1] so cosine similarity is theoretically >= 0.
 * Result is clamped to [0, 1] to handle floating-point edge cases.
 *
 * Formula:
 *   dot   = sum(a[i] * b[i])
 *   normA = sqrt(sum(a[i]^2))
 *   normB = sqrt(sum(b[i]^2))
 *   cosine = dot / (normA * normB)
 *   result = clamp(cosine, 0, 1)
 *
 * Zero-vector input -> returns 0 (no similarity).
 * NaN or Infinity -> returns 0 with warning.
 */

import { Injectable } from '@nestjs/common';

@Injectable()
export class VectorSimilarityService {

  /**
   * Computes cosine similarity between two feature vectors.
   * Returns a value in [0, 1].
   */
  compute(
    a: readonly number[],
    b: readonly number[],
  ): { readonly score: number; readonly warning: string | null } {
    // Guard: non-finite inputs
    if (a.some((v) => !Number.isFinite(v)) || b.some((v) => !Number.isFinite(v))) {
      return {
        score: 0,
        warning: 'Vector contains NaN or Infinity; cosine similarity set to 0',
      };
    }

    let dot   = 0;
    let normA = 0;
    let normB = 0;

    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
      dot   += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    // Zero-vector: no meaningful similarity
    if (normA === 0 || normB === 0) {
      return { score: 0, warning: null };
    }

    const cosine = dot / (normA * normB);

    // Clamp to [0, 1] for floating-point safety
    const clamped = Math.max(0, Math.min(1, cosine));
    return { score: clamped, warning: null };
  }
}
