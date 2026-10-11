import {
  PatternDatasetCandle,
  PatternDatasetExclusionReason,
  PatternDatasetLabelDefinition,
  PatternDatasetTarget,
} from './pattern-dataset.types';
import { HistoricalPatternMemoryRecord } from '../memory/pattern-memory.types';

export type PatternOutcomeResolution =
  | { readonly valid: true; readonly targets: readonly PatternDatasetTarget[] }
  | {
      readonly valid: false;
      readonly reason: PatternDatasetExclusionReason;
      readonly detail: string;
    };

export function resolvePatternOutcomes(
  record: HistoricalPatternMemoryRecord,
  suppliedCandles: readonly PatternDatasetCandle[],
  horizons: readonly number[],
  labelDefinition: PatternDatasetLabelDefinition,
): PatternOutcomeResolution {
  const observation = record.observation;
  const entryPrice = observation.currentPrice;

  if (!entryPrice || !Number.isFinite(entryPrice) || entryPrice <= 0) {
    return invalid('INVALID_OBSERVATION', 'Observation has no usable entry price.');
  }

  const observationTime = Date.parse(record.identity.timestamp);
  if (!Number.isFinite(observationTime)) {
    return invalid('INVALID_OBSERVATION', 'Observation timestamp is invalid.');
  }

  const matching = suppliedCandles.filter((candle) =>
    matchesIdentity(record, candle),
  );

  if (matching.length === 0) {
    return invalid('MISSING_OUTCOME_SERIES', 'No candle series matches the observation identity.');
  }

  const validation = validateCandles(matching);
  if (validation) {
    return invalid('INVALID_OUTCOME_SERIES', validation);
  }

  const chronological = [...matching].sort(
    (left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp),
  );

  // A label can only examine timestamps strictly after the observation. This
  // is the central 006D look-ahead boundary.
  const future = chronological.filter(
    (candle) => Date.parse(candle.timestamp) > observationTime,
  );
  const maxHorizon = Math.max(...horizons);

  if (future.length < maxHorizon) {
    return invalid(
      'INSUFFICIENT_FUTURE_CANDLES',
      `Required ${maxHorizon} future candles, received ${future.length}.`,
    );
  }

  const expectedSpacingMs = intervalMilliseconds(record.identity.timeframe);
  if (expectedSpacingMs === null) {
    return invalid(
      'INVALID_OUTCOME_SERIES',
      `Unsupported outcome interval '${record.identity.timeframe}'.`,
    );
  }

  const targetWindow = future.slice(0, maxHorizon);
  for (let index = 0; index < targetWindow.length; index += 1) {
    const expected = observationTime + expectedSpacingMs * (index + 1);
    const actual = Date.parse(targetWindow[index].timestamp);

    if (actual !== expected) {
      return invalid(
        'NON_CONTIGUOUS_FUTURE_CANDLES',
        `Expected future candle at ${new Date(expected).toISOString()}, received ${targetWindow[index].timestamp}.`,
      );
    }
  }

  return {
    valid: true,
    targets: horizons.map((horizonBars) => {
      const window = targetWindow.slice(0, horizonBars);
      const last = window[window.length - 1];
      const forwardReturnPercentage = percentageChange(entryPrice, last.close);
      const maxFavorableExcursionPercentage = Math.max(
        ...window.map((candle) => percentageChange(entryPrice, candle.high)),
      );
      const maxAdverseExcursionPercentage = Math.min(
        ...window.map((candle) => percentageChange(entryPrice, candle.low)),
      );

      return {
        horizonBars,
        interval: record.identity.timeframe,
        forwardReturnPercentage,
        maxFavorableExcursionPercentage,
        maxAdverseExcursionPercentage,
        label: classify(forwardReturnPercentage, labelDefinition),
        outcomeObservedAt: last.timestamp,
      };
    }),
  };
}

function matchesIdentity(
  record: HistoricalPatternMemoryRecord,
  candle: PatternDatasetCandle,
): boolean {
  const identity = record.identity;

  return (
    candle.symbol.trim().toUpperCase() === identity.symbol &&
    candle.exchange.trim().toUpperCase() === identity.exchange &&
    candle.assetType.trim().toUpperCase() === identity.assetType &&
    candle.currency.trim().toUpperCase() === identity.currency &&
    candle.timeframe === identity.timeframe &&
    candle.source.trim().toLowerCase() === identity.source
  );
}

function validateCandles(candles: readonly PatternDatasetCandle[]): string | null {
  const timestamps = new Set<string>();
  let previous = -Infinity;

  for (const candle of candles) {
    const timestamp = Date.parse(candle.timestamp);
    if (!Number.isFinite(timestamp)) return `Invalid candle timestamp '${candle.timestamp}'.`;
    if (timestamps.has(candle.timestamp)) return `Duplicate candle timestamp '${candle.timestamp}'.`;
    if (timestamp < previous) return 'Outcome candles are out of chronological order.';
    timestamps.add(candle.timestamp);
    previous = timestamp;

    if (
      ![candle.open, candle.high, candle.low, candle.close, candle.volume].every(
        Number.isFinite,
      ) ||
      candle.open <= 0 ||
      candle.high <= 0 ||
      candle.low <= 0 ||
      candle.close <= 0 ||
      candle.volume < 0 ||
      candle.high < Math.max(candle.open, candle.close, candle.low) ||
      candle.low > Math.min(candle.open, candle.close, candle.high)
    ) {
      return `Invalid OHLCV data at '${candle.timestamp}'.`;
    }
  }

  return null;
}

function intervalMilliseconds(interval: string): number | null {
  const values: Record<string, number> = {
    '1M': 60_000,
    '5M': 5 * 60_000,
    '15M': 15 * 60_000,
    '30M': 30 * 60_000,
    '1H': 60 * 60_000,
    '1D': 24 * 60 * 60_000,
    '1W': 7 * 24 * 60 * 60_000,
  };

  return values[interval] ?? null;
}

function percentageChange(entry: number, value: number): number {
  return Number((((value - entry) / entry) * 100).toFixed(10));
}

function classify(
  forwardReturnPercentage: number,
  definition: PatternDatasetLabelDefinition,
): number | string {
  if (definition.kind === 'CONTINUOUS_RETURN') {
    return forwardReturnPercentage;
  }

  const neutralBand = definition.neutralBandPercentage ?? 0.25;

  if (definition.kind === 'THREE_CLASS') {
    if (forwardReturnPercentage > neutralBand) return 'UP';
    if (forwardReturnPercentage < -neutralBand) return 'DOWN';
    return 'NEUTRAL';
  }

  const strongBand = definition.strongBandPercentage ?? Math.max(1, neutralBand * 2);
  if (strongBand <= neutralBand) {
    throw new Error('Five-class labels require strongBandPercentage above neutralBandPercentage.');
  }
  if (forwardReturnPercentage >= strongBand) return 'STRONG_UP';
  if (forwardReturnPercentage > neutralBand) return 'UP';
  if (forwardReturnPercentage <= -strongBand) return 'STRONG_DOWN';
  if (forwardReturnPercentage < -neutralBand) return 'DOWN';
  return 'NEUTRAL';
}

function invalid(
  reason: PatternDatasetExclusionReason,
  detail: string,
): PatternOutcomeResolution {
  return { valid: false, reason, detail };
}
