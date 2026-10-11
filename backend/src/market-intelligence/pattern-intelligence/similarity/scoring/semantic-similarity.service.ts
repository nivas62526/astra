/**
 * ASTRA 006I-F -- Semantic Similarity Service
 *
 * Compares 6 market state dimensions between query and historical observation.
 * Prevents mathematically similar vectors in completely different market regimes
 * from being ranked as highly similar.
 *
 * Dimension weights (sum = 1.0):
 *   trend:      0.25
 *   momentum:   0.20
 *   volatility: 0.20
 *   volume:     0.15
 *   structure:  0.10
 *   regime:     0.10
 *
 * Each dimension: exact match = 1, mismatch = 0.
 * Result: weighted mean in [0, 1].
 */

import { Injectable } from '@nestjs/common';

import {
  PatternSemanticFingerprint,
} from '../../features/pattern-feature.types';

const SEMANTIC_WEIGHTS: Record<keyof Omit<PatternSemanticFingerprint, 'key'>, number> = {
  trend:      0.25,
  momentum:   0.20,
  volatility: 0.20,
  volume:     0.15,
  structure:  0.10,
  regime:     0.10,
};

@Injectable()
export class SemanticSimilarityService {

  /**
   * Computes a weighted semantic similarity score in [0, 1].
   */
  compute(
    current: PatternSemanticFingerprint,
    historical: PatternSemanticFingerprint,
  ): number {
    let score = 0;

    for (const [dim, weight] of Object.entries(SEMANTIC_WEIGHTS) as [
      keyof typeof SEMANTIC_WEIGHTS,
      number,
    ][]) {
      if (current[dim] === historical[dim]) {
        score += weight;
      }
    }

    return Math.max(0, Math.min(1, score));
  }

  /**
   * Fast exact-key comparison.
   * True when all 6 dimensions match simultaneously.
   */
  exactKeyMatch(
    current: PatternSemanticFingerprint,
    historical: PatternSemanticFingerprint,
  ): boolean {
    return current.key === historical.key;
  }
}
