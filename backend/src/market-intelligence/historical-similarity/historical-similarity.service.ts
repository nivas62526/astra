import { Injectable } from '@nestjs/common';
import { HistoricalPatternSimilarityService } from '../pattern-intelligence/similarity/historical-pattern-similarity.service';
import type { PatternObservation } from '../pattern-intelligence/features/pattern-feature.types';
import type { HistoricalSimilarityMatch } from '../pattern-intelligence/similarity/similarity.types';
import {
  HistoricalFeatureComparison,
  HistoricalSimilarityContextRequest,
  HistoricalSimilarityIntelligenceResult,
  HistoricalSituationMatch,
} from './historical-similarity.types';

const DEFAULT_CANDIDATE_LIMIT = 50;
const DEFAULT_FINAL_LIMIT = 10;
const DEFAULT_MINIMUM_SIMILARITY = 0.7;

@Injectable()
export class HistoricalSimilarityIntelligenceService {
  constructor(
    private readonly historicalPatternSimilarity: HistoricalPatternSimilarityService,
  ) {}

  async analyze(
    request: HistoricalSimilarityContextRequest,
  ): Promise<HistoricalSimilarityIntelligenceResult> {
    const snapshot = request.input?.snapshot;
    if (!snapshot) {
      return this.unavailable(
        'CURRENT_SNAPSHOT_MISSING',
        'A valid current 006B pattern observation is required; KCE context was not converted into synthetic features.',
      );
    }
    if (
      snapshot.identity.symbol.trim().toUpperCase() !==
      request.context.snapshot.instrument.symbol.trim().toUpperCase()
    ) {
      return this.unavailable(
        'INSTRUMENT_MISMATCH',
        'The current pattern observation does not match the KCE instrument identity.',
      );
    }
    const candidateLimit =
      request.input?.candidateLimit ?? DEFAULT_CANDIDATE_LIMIT;
    const finalLimit = request.input?.finalLimit ?? DEFAULT_FINAL_LIMIT;
    const minimumSimilarity =
      request.input?.minimumSimilarity ?? DEFAULT_MINIMUM_SIMILARITY;
    if (
      !Number.isInteger(candidateLimit) ||
      !Number.isInteger(finalLimit) ||
      candidateLimit < 1 ||
      finalLimit < 1 ||
      finalLimit > candidateLimit ||
      minimumSimilarity < 0 ||
      minimumSimilarity > 1
    ) {
      return this.unavailable(
        'QUERY_CONFIGURATION_INVALID',
        'Candidate limits and minimum similarity must be valid, bounded values.',
      );
    }
    const source = await this.historicalPatternSimilarity.findSimilar({
      snapshot,
      candidateLimit,
      finalLimit,
      minimumSimilarity,
      filters: {
        symbol: snapshot.identity.symbol,
        exchange: snapshot.identity.exchange,
        assetType: snapshot.identity.assetType,
        currency: snapshot.identity.currency,
        timeframe: snapshot.identity.timeframe,
        requireValidQuality: true,
        excludeObservationId: undefined,
      },
      requestId: request.requestId,
      requestedAt: request.context.snapshot.analysisAt,
    });
    // 006I v1.0 contains observation-time trend-state statistics, not future
    // outcomes. Only expose an outcome when its recorded return is available.
    const recordedOutcome =
      source.evidence?.outcomeDistribution.meanReturn === null ||
      source.evidence?.outcomeDistribution.meanReturn === undefined
        ? null
        : source.evidence.outcomeDistribution;
    const matches =
      source.evidence?.matches.map((match) =>
        this.match(snapshot, match, recordedOutcome),
      ) ?? [];
    const excludedCandidates = source.failures.map((failure) => ({
      candidateId: null,
      code: failure.code,
      reason: failure.message,
    }));
    const warnings = [
      ...source.failures.map((failure) => failure.message),
      ...(source.status === 'NO_HISTORY'
        ? ['No compatible historical records were found.']
        : []),
      ...(source.evidence?.outcomeDistribution.meanReturn === null
        ? [
            'No future historical outcome was used as an input feature or implied as a prediction.',
          ]
        : []),
      ...(request.context.availability !== 'AVAILABLE'
        ? [
            'KCE context is partial; historical similarity remains supporting evidence only.',
          ]
        : []),
    ];
    return {
      version: 'HISTORICAL-SIMILARITY-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability:
        source.status === 'SUCCESS'
          ? 'AVAILABLE'
          : source.status === 'PARTIAL' || source.status === 'NO_HISTORY'
            ? 'PARTIAL'
            : 'UNAVAILABLE',
      sourceResult: {
        status: source.status,
        success: source.success,
        similarityId: source.similarityId,
        provenance: source.evidence?.provenance ?? null,
      },
      matches,
      excludedCandidates,
      warnings,
    };
  }

  private match(
    current: PatternObservation,
    match: HistoricalSimilarityMatch,
    outcome: HistoricalSituationMatch['recordedOutcome'],
  ): HistoricalSituationMatch {
    const currentValues = new Map(
      current.featureVector.names.map((name, index) => [
        name,
        {
          value: current.featureVector.values[index],
          availability: current.featureVector.availability[index],
        },
      ]),
    );
    const comparisons: HistoricalFeatureComparison[] =
      match.observation.featureVector.names.map((feature, index) => {
        const left = currentValues.get(feature);
        const rightAvailability =
          match.observation.featureVector.availability[index];
        const rightValue = match.observation.featureVector.values[index];
        if (
          !left ||
          left.availability !== 'AVAILABLE' ||
          rightAvailability !== 'AVAILABLE'
        )
          return {
            feature,
            currentValue: left?.value ?? null,
            historicalValue: rightValue ?? null,
            relation: 'MISSING',
          };
        return {
          feature,
          currentValue: left.value,
          historicalValue: rightValue,
          relation:
            Math.abs(left.value - rightValue) <= 0.1 ? 'SIMILAR' : 'DIFFERENT',
        };
      });
    return {
      rank: match.rank,
      observationId: match.observationId,
      observedAt: match.observedAt,
      sourceRecordId: match.identityHash,
      similarity: match.score.finalSimilarity,
      featureComparisons: comparisons,
      recordedOutcome: outcome,
      limitation:
        outcome === null
          ? 'The underlying 006I record contains observation-time state, not a recorded future outcome.'
          : null,
    };
  }

  private unavailable(
    code: string,
    reason: string,
  ): HistoricalSimilarityIntelligenceResult {
    return {
      version: 'HISTORICAL-SIMILARITY-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability: 'UNAVAILABLE',
      sourceResult: {
        status: 'REJECTED',
        success: false,
        similarityId: 'NOT_RUN',
        provenance: null,
      },
      matches: [],
      excludedCandidates: [{ candidateId: null, code, reason }],
      warnings: [reason],
    };
  }
}
