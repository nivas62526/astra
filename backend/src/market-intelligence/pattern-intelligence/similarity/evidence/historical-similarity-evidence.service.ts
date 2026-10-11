/**
 * ASTRA 006I-J -- Historical Similarity Evidence Service
 *
 * Converts ranked matches + outcome distribution into a structured
 * HistoricalSimilarityEvidence that conforms to EvidenceSignal (006E).
 *
 * Evidence direction derived from historical trend distribution:
 *   positiveRate > 0.60  -> BULLISH
 *   negativeRate > 0.60  -> BEARISH
 *   |pos - neg| < 0.20   -> NEUTRAL
 *   otherwise            -> UNKNOWN
 *
 * Strength formula:  topSim * N / (N + 10)
 * Confidence formula: meanSim * min(N / 20, 1)
 * Reliability:  STRONG=0.90, MODERATE=0.70, WEAK=0.40, else=0.0
 * DataQuality:  mean(historical quality.score) over all matches
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalSimilarityMatch,
  HistoricalOutcomeDistribution,
  HistoricalSimilarityEvidence,
  SimilarityEvidenceQuality,
  SimilarityProvenance,
  SIMILARITY_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION,
} from '../similarity.types';

import { EvidenceDirection } from '../../decision/decision-model.types';

// ---------------------------------------------------------------------------
// Evidence builder inputs
// ---------------------------------------------------------------------------

export interface EvidenceBuildInput {
  readonly matches: readonly HistoricalSimilarityMatch[];
  readonly outcomeDistribution: HistoricalOutcomeDistribution;
  readonly requestId: string;
  readonly queriedAt: string;
  readonly timeframe: string;
  readonly candidatesRetrieved: number;
  readonly candidatesCompatible: number;
  readonly searchLatencyMs: number;
  readonly rankingLatencyMs: number;
  readonly totalLatencyMs: number;
}

// ---------------------------------------------------------------------------
// Evidence service
// ---------------------------------------------------------------------------

@Injectable()
export class HistoricalSimilarityEvidenceService {

  build(input: EvidenceBuildInput): HistoricalSimilarityEvidence {
    const {
      matches,
      outcomeDistribution: dist,
      requestId,
      queriedAt,
      timeframe,
      candidatesRetrieved,
      candidatesCompatible,
      searchLatencyMs,
      rankingLatencyMs,
      totalLatencyMs,
    } = input;

    const matchCount = matches.length;

    const topSimilarity =
      matchCount > 0 ? matches[0].score.finalSimilarity : 0;

    const meanSimilarity =
      matchCount > 0
        ? matches.reduce((sum, m) => sum + m.score.finalSimilarity, 0) / matchCount
        : 0;

    const evidenceQuality = this.classifyQuality(matchCount, topSimilarity);
    const direction       = this.deriveDirection(dist);
    const strength        = this.deriveStrength(topSimilarity, matchCount);
    const confidence      = this.deriveConfidence(meanSimilarity, matchCount);
    const reliability     = this.deriveReliability(evidenceQuality);
    const dataQuality     = this.deriveDatQuality(matches);

    const provenance: SimilarityProvenance = {
      source:                    'HISTORICAL_PATTERN_MEMORY',
      memoryContractVersion:     SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION,
      similarityContractVersion: SIMILARITY_CONTRACT_VERSION,
      vectorVersion:             SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION,
      requestId,
      queriedAt,
      candidatesRetrieved,
      candidatesCompatible,
      matchesFound: matchCount,
      matchedObservationIds: Object.freeze(matches.map((m) => m.observationId)),
      searchLatencyMs,
      rankingLatencyMs,
      totalLatencyMs,
    };

    return Object.freeze<HistoricalSimilarityEvidence>({
      // EvidenceSignal fields
      id:          crypto.randomUUID(),
      source:      'ASTRA_006I_HISTORICAL_SIMILARITY',
      category:    'HISTORICAL',
      direction,
      strength:    clamp01(strength),
      confidence:  clamp01(confidence),
      reliability: clamp01(reliability),
      dataQuality: clamp01(dataQuality),
      timestamp:   queriedAt,
      timeframe,
      provenance:  JSON.stringify(provenance),

      // 006I-specific
      matches:             Object.freeze([...matches]),
      outcomeDistribution: Object.freeze({ ...dist }),
      evidenceQuality,
      matchCount,
      topSimilarity:  clamp01(topSimilarity),
      meanSimilarity: clamp01(meanSimilarity),
    });
  }

  // ---------------------------------------------------------------------------
  // Derivation helpers
  // ---------------------------------------------------------------------------

  private classifyQuality(
    matchCount: number,
    topSimilarity: number,
  ): SimilarityEvidenceQuality {
    if (matchCount === 0)                                    return 'INSUFFICIENT';
    if (matchCount >= 10 && topSimilarity >= 0.85)          return 'STRONG';
    if (matchCount >= 5  && topSimilarity >= 0.75)          return 'MODERATE';
    return 'WEAK';
  }

  private deriveDirection(
    dist: HistoricalOutcomeDistribution,
  ): EvidenceDirection {
    if (dist.sampleSize === 0)              return 'UNKNOWN';
    if (dist.positiveRate > 0.60)           return 'BULLISH';
    if (dist.negativeRate > 0.60)           return 'BEARISH';
    if (Math.abs(dist.positiveRate - dist.negativeRate) < 0.20) return 'NEUTRAL';
    return 'UNKNOWN';
  }

  private deriveStrength(topSimilarity: number, n: number): number {
    // Decays toward 0 as sample size shrinks.
    // n=1 -> 1/11 ~= 0.09; n=10 -> 10/20 = 0.5; n=90 -> 90/100 = 0.9
    return topSimilarity * (n / (n + 10));
  }

  private deriveConfidence(meanSimilarity: number, n: number): number {
    // Requires both quality matches AND quantity.
    // n=1  -> 0.05; n=20 -> meanSim * 1.0
    return meanSimilarity * Math.min(n / 20, 1);
  }

  private deriveReliability(quality: SimilarityEvidenceQuality): number {
    switch (quality) {
      case 'STRONG':       return 0.90;
      case 'MODERATE':     return 0.70;
      case 'WEAK':         return 0.40;
      default:             return 0.0;
    }
  }

  private deriveDatQuality(matches: readonly HistoricalSimilarityMatch[]): number {
    if (matches.length === 0) return 0;
    const sum = matches.reduce(
      (acc, m) => acc + m.observation.quality.score,
      0,
    );
    return sum / matches.length;
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}
