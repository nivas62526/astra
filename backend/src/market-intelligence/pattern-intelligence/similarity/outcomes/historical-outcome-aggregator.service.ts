/**
 * ASTRA 006I-H -- Historical Outcome Aggregator
 *
 * Aggregates historical trend state distribution across matched observations.
 *
 * IMPORTANT (v1.0):
 *   006C stores PatternObservation only -- no future-derived outcomes.
 *   Return statistics (meanReturn, medianReturn, etc.) are always null.
 *   The directional distribution is derived from historical marketState.trend --
 *   the trend that existed AT observation time, NOT a future return label.
 *
 *   Display as: "historical trend state distribution"
 *   NEVER as:   "probability of going up"
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalSimilarityMatch,
  HistoricalOutcomeDistribution,
} from '../similarity.types';

@Injectable()
export class HistoricalOutcomeAggregatorService {

  aggregate(
    matches: readonly HistoricalSimilarityMatch[],
  ): HistoricalOutcomeDistribution {
    if (matches.length === 0) {
      return Object.freeze(this.emptyDistribution());
    }

    let positiveCount = 0;
    let negativeCount = 0;
    let neutralCount  = 0;

    for (const match of matches) {
      const trend = match.observation.marketState.trend;

      if (trend === 'BULLISH') {
        positiveCount++;
      } else if (trend === 'BEARISH') {
        negativeCount++;
      } else {
        neutralCount++;
      }
    }

    const sampleSize = matches.length;

    return Object.freeze({
      sampleSize,
      positiveCount,
      negativeCount,
      neutralCount,
      unresolvedCount: 0,
      unknownCount: 0,
      positiveRate: positiveCount / sampleSize,
      negativeRate: negativeCount / sampleSize,
      neutralRate:  neutralCount  / sampleSize,
      // Future-outcome statistics: all null in v1.0
      meanReturn:   null,
      medianReturn: null,
      meanMfe:      null,
      medianMfe:    null,
      meanMae:      null,
      medianMae:    null,
      bestReturn:   null,
      worstReturn:  null,
    });
  }

  private emptyDistribution(): HistoricalOutcomeDistribution {
    return {
      sampleSize:      0,
      positiveCount:   0,
      negativeCount:   0,
      neutralCount:    0,
      unresolvedCount: 0,
      unknownCount:    0,
      positiveRate:    0,
      negativeRate:    0,
      neutralRate:     0,
      meanReturn:      null,
      medianReturn:    null,
      meanMfe:         null,
      medianMfe:       null,
      meanMae:         null,
      medianMae:       null,
      bestReturn:      null,
      worstReturn:     null,
    };
  }
}
