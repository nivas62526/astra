/**
 * ASTRA 006J-E -- Historical Match Adapter
 *
 * Converts HistoricalSimilarityMatch[] → HistoricalMatch[]
 * for the HistoricalCalibrationService in 006E.
 *
 * HistoricalCalibrationService requires:
 *   { patternId, similarity, outcomeDirection, outcomeStrength,
 *     regime, timeframe, dataQuality }
 *
 * 006I provides this via:
 *   match.observationId    → patternId
 *   match.score.finalSimilarity → similarity
 *   match.observation.marketState.trend → outcomeDirection
 *   match.score.semanticSimilarity      → outcomeStrength (proxy)
 *   match.observation.marketState.regime → regime
 *   match.observation.identity.timeframe → timeframe
 *   match.observation.quality.score     → dataQuality
 *
 * NOTE: outcomeDirection in 006E's HistoricalMatch is the "direction the
 * market moved AFTER the historical pattern" per the type comment.
 * In 006I v1.0 there are no future-derived outcomes. We use the
 * historical marketState.trend as the best available proxy, which
 * represents the trend state AT observation time -- not a future label.
 * This is made explicit in the provenance.
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalMatch,
} from '../../decision/historical-calibration.types';

import {
  HistoricalSimilarityMatch,
  HistoricalSimilarityEvidence,
} from '../../similarity/similarity.types';

import { DecisionDirection } from '../../decision/decision-model.types';

@Injectable()
export class HistoricalMatchAdapter {

  /**
   * Converts all safe 006I matches to HistoricalMatch[] for 006E calibration.
   *
   * Invalid or unrepresentable matches are skipped rather than aborting
   * the conversion. The caller is responsible for passing only safe matches
   * (filtered by IntegrationSafetyService).
   */
  toHistoricalMatches(
    safeMatches: readonly HistoricalSimilarityMatch[],
    evidence: HistoricalSimilarityEvidence,
  ): readonly HistoricalMatch[] {
    const results: HistoricalMatch[] = [];

    for (const match of safeMatches) {
      try {
        const historical = this.convertMatch(match, evidence);
        if (historical) results.push(historical);
      } catch {
        // Skip unconvertible match without aborting
      }
    }

    return Object.freeze([...results]);
  }

  private convertMatch(
    match: HistoricalSimilarityMatch,
    evidence: HistoricalSimilarityEvidence,
  ): HistoricalMatch | null {
    const trend = match.observation?.marketState?.trend;
    const direction = this.trendToDirection(trend);

    // outcomeStrength: use semantic similarity as proxy
    // (structural pattern match quality, not a return magnitude)
    const outcomeStrength = clamp01(match.score.semanticSimilarity);

    // regime from observation market state
    const regime = match.observation?.marketState?.regime ?? 'UNKNOWN';

    // timeframe from identity
    const timeframe = match.observation?.identity?.timeframe ?? evidence.timeframe;

    // dataQuality from observation quality
    const dataQuality = clamp01(match.observation?.quality?.score ?? 0);

    return Object.freeze<HistoricalMatch>({
      patternId:        match.observationId,
      similarity:       clamp01(match.score.finalSimilarity),
      outcomeDirection: direction,
      outcomeStrength,
      regime,
      timeframe,
      dataQuality,
    });
  }

  private trendToDirection(trend: string | undefined): DecisionDirection {
    switch (trend) {
      case 'BULLISH': return 'BULLISH';
      case 'BEARISH': return 'BEARISH';
      case 'NEUTRAL': return 'NEUTRAL';
      default:        return 'UNKNOWN';
    }
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}
