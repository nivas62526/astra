/**
 * ASTRA 006I-F -- Feature-Level Similarity Service
 *
 * Computes per-feature agreement between query and historical vectors,
 * weighted by the availability state of each feature.
 *
 * Availability weight rules:
 *   current=AVAILABLE, historical=AVAILABLE  -> delta + weight 1.0
 *   current=AVAILABLE, historical=MISSING    -> delta 0, weight 0.5  (partial penalty)
 *   current=AVAILABLE, historical=INVALID    -> delta 0, weight 0.3  (stronger penalty)
 *   current=MISSING or current=INVALID       -> excluded (weight 0)
 *
 * Formula:
 *   score = sum(delta[i] * weight[i]) / sum(weight[i])
 *   if sum(weight) === 0 -> return 0
 */

import { Injectable } from '@nestjs/common';

import {
  PatternFeatureAvailability,
} from '../../features/pattern-feature.types';

@Injectable()
export class FeatureSimilarityService {

  compute(
    currentValues: readonly number[],
    currentAvailability: readonly PatternFeatureAvailability[],
    historicalValues: readonly number[],
    historicalAvailability: readonly PatternFeatureAvailability[],
  ): number {
    const len = Math.min(
      currentValues.length,
      historicalValues.length,
      currentAvailability.length,
      historicalAvailability.length,
    );

    let weightedSum = 0;
    let totalWeight = 0;

    for (let i = 0; i < len; i++) {
      const ca = currentAvailability[i];
      const ha = historicalAvailability[i];

      // Current feature not available: cannot score this dimension
      if (ca !== 'AVAILABLE') continue;

      if (ha === 'AVAILABLE') {
        const delta = 1 - Math.abs(currentValues[i] - historicalValues[i]);
        weightedSum += delta * 1.0;
        totalWeight += 1.0;
      } else if (ha === 'MISSING') {
        // Historical was missing where current has data: partial penalty
        weightedSum += 0;
        totalWeight += 0.5;
      } else {
        // ha === 'INVALID': stronger penalty
        weightedSum += 0;
        totalWeight += 0.3;
      }
    }

    if (totalWeight === 0) return 0;

    return Math.max(0, Math.min(1, weightedSum / totalWeight));
  }
}
