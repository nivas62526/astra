import { Injectable } from '@nestjs/common';
import {
  IntermarketAvailability,
  IntermarketCorrelation,
  IntermarketIntelligenceResult,
  IntermarketObservation,
  IntermarketRelationshipInput,
  IntermarketSignal,
} from './intermarket-intelligence.types';

const MIN_RETURN_SAMPLES = 3;

interface NormalizedObservation extends IntermarketObservation {
  readonly timestamp: string;
}

function key(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function normalizeObservations(
  observations: readonly IntermarketObservation[] | undefined,
  label: string,
  warnings: string[],
): NormalizedObservation[] {
  const byTimestamp = new Map<string, NormalizedObservation>();
  for (const observation of observations ?? []) {
    const parsedTimestamp = new Date(observation?.timestamp);
    if (
      !observation ||
      Number.isNaN(parsedTimestamp.valueOf()) ||
      !Number.isFinite(observation.close) ||
      observation.close <= 0 ||
      !observation.source?.trim()
    ) {
      warnings.push(
        `${label} contains an invalid observation that was rejected.`,
      );
      continue;
    }
    const timestamp = parsedTimestamp.toISOString();
    if (byTimestamp.has(timestamp)) {
      warnings.push(
        `${label} contains a duplicate timestamp that was rejected.`,
      );
      continue;
    }
    byTimestamp.set(timestamp, {
      ...observation,
      timestamp,
      source: observation.source.trim(),
    });
  }
  return [...byTimestamp.values()].sort(
    (left, right) =>
      new Date(left.timestamp).valueOf() - new Date(right.timestamp).valueOf(),
  );
}

function returns(
  observations: readonly NormalizedObservation[],
): Map<string, number> {
  const result = new Map<string, number>();
  for (let index = 1; index < observations.length; index += 1) {
    const previous = observations[index - 1];
    const current = observations[index];
    result.set(
      current.timestamp,
      (current.close - previous.close) / previous.close,
    );
  }
  return result;
}

function correlation(
  left: readonly number[],
  right: readonly number[],
): number | null {
  if (left.length < MIN_RETURN_SAMPLES || left.length !== right.length)
    return null;
  const leftMean = left.reduce((sum, value) => sum + value, 0) / left.length;
  const rightMean = right.reduce((sum, value) => sum + value, 0) / right.length;
  const numerator = left.reduce(
    (sum, value, index) =>
      sum + (value - leftMean) * (right[index] - rightMean),
    0,
  );
  const leftVariance = left.reduce(
    (sum, value) => sum + (value - leftMean) ** 2,
    0,
  );
  const rightVariance = right.reduce(
    (sum, value) => sum + (value - rightMean) ** 2,
    0,
  );
  const denominator = Math.sqrt(leftVariance * rightVariance);
  if (denominator === 0) {
    return null;
  }
  const coefficient = Number((numerator / denominator).toFixed(6));
  return Object.is(coefficient, -0) ? 0 : coefficient;
}

@Injectable()
export class IntermarketIntelligenceService {
  analyze(input?: IntermarketRelationshipInput): IntermarketIntelligenceResult {
    const warnings: string[] = [];
    if (!input || !input.related?.length) return this.unavailable(warnings);
    const target = normalizeObservations(
      input.targetObservations,
      'Target market',
      warnings,
    );
    if (target.length < MIN_RETURN_SAMPLES + 1) {
      warnings.push(
        'Target market has insufficient valid history for correlation.',
      );
    }
    const targetReturns = returns(target);
    const relationships: IntermarketCorrelation[] = [];
    const signals: IntermarketSignal[] = [];
    const evidence: string[] = [];

    for (const related of input.related) {
      const symbol = key(related.symbol);
      const series = normalizeObservations(
        input.relatedObservations[symbol] ??
          input.relatedObservations[related.symbol],
        symbol,
        warnings,
      );
      const relatedReturns = returns(series);
      const timestamps = [...targetReturns.keys()].filter((timestamp) =>
        relatedReturns.has(timestamp),
      );
      if (
        targetReturns.size > 0 &&
        relatedReturns.size > 0 &&
        (timestamps.length < targetReturns.size ||
          timestamps.length < relatedReturns.size)
      ) {
        warnings.push(
          `${symbol} observations were not fully time-aligned with the target market.`,
        );
      }
      const left = timestamps.map(
        (timestamp) => targetReturns.get(timestamp) as number,
      );
      const right = timestamps.map(
        (timestamp) => relatedReturns.get(timestamp) as number,
      );
      const coefficient = correlation(left, right);
      const relationship: IntermarketCorrelation = {
        relatedSymbol: symbol,
        coefficient,
        sampleSize: timestamps.length,
        windowStart: timestamps[0] ?? null,
        windowEnd: timestamps.at(-1) ?? null,
        valid: coefficient !== null,
      };
      relationships.push(relationship);
      signals.push(
        this.signal(
          symbol,
          coefficient,
          left.at(-1),
          right.at(-1),
          timestamps.length,
        ),
      );
      if (coefficient !== null) {
        evidence.push(
          `${symbol}: correlation ${coefficient} across ${timestamps.length} aligned return observations; correlation is not causation.`,
        );
      }
      if (series.length > 0 && target.length > 0) {
        const gap = Math.abs(
          new Date(series.at(-1)!.timestamp).valueOf() -
            new Date(target.at(-1)!.timestamp).valueOf(),
        );
        if (gap > 7 * 86_400_000)
          warnings.push(
            `${symbol} latest observation is stale relative to the target market.`,
          );
      }
    }

    const valid = relationships.filter(
      (relationship) => relationship.valid,
    ).length;
    const availability: IntermarketAvailability =
      valid === 0
        ? 'UNAVAILABLE'
        : valid === relationships.length
          ? 'AVAILABLE'
          : 'PARTIAL';
    if (valid === 0)
      evidence.push(
        'No relationship had sufficient aligned, variable return history.',
      );
    return {
      version: 'INTERMARKET-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability,
      relationships,
      signals,
      evidence,
      warnings,
    };
  }

  private signal(
    symbol: string,
    coefficient: number | null,
    targetReturn: number | undefined,
    relatedReturn: number | undefined,
    sampleSize: number,
  ): IntermarketSignal {
    if (
      coefficient === null ||
      sampleSize < MIN_RETURN_SAMPLES ||
      targetReturn === undefined ||
      relatedReturn === undefined
    ) {
      return {
        relatedSymbol: symbol,
        state: 'INSUFFICIENT_DATA',
        reason:
          'Insufficient aligned, variable return history for correlation.',
      };
    }
    if (Math.abs(coefficient) < 0.2)
      return {
        relatedSymbol: symbol,
        state: 'NEUTRAL',
        reason: 'Observed correlation is near zero.',
      };
    const sameDirection = Math.sign(targetReturn) === Math.sign(relatedReturn);
    const consistent = coefficient > 0 ? sameDirection : !sameDirection;
    return {
      relatedSymbol: symbol,
      state: consistent ? 'CONFIRMING' : 'CONFLICTING',
      reason:
        'Current co-movement is assessed against the observed historical correlation; it is not causal evidence.',
    };
  }

  private unavailable(warnings: string[]): IntermarketIntelligenceResult {
    if (warnings.length === 0)
      warnings.push('No related-market data was supplied.');
    return {
      version: 'INTERMARKET-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability: 'UNAVAILABLE',
      relationships: [],
      signals: [],
      evidence: [],
      warnings,
    };
  }
}
