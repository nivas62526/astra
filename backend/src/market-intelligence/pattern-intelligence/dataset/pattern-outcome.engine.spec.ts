import { resolvePatternOutcomes } from './pattern-outcome.engine';
import { createPatternObservationFixture } from '../memory/pattern-memory.fixture';
import { derivePatternMemoryIdentity } from '../memory/pattern-memory.identity';
import {
  HistoricalPatternMemoryRecord,
  PATTERN_MEMORY_QDRANT_COLLECTION,
} from '../memory/pattern-memory.types';
import {
  PatternDatasetCandle,
  PatternDatasetLabelDefinition,
} from './pattern-dataset.types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const THREE_CLASS_LABEL: PatternDatasetLabelDefinition = {
  kind: 'THREE_CLASS',
  neutralBandPercentage: 0.25,
};

const FIVE_CLASS_LABEL: PatternDatasetLabelDefinition = {
  kind: 'FIVE_CLASS',
  neutralBandPercentage: 0.25,
  strongBandPercentage: 1.0,
};

const CONTINUOUS_LABEL: PatternDatasetLabelDefinition = {
  kind: 'CONTINUOUS_RETURN',
};

function makeRecord(
  overrides: Parameters<typeof createPatternObservationFixture>[0] = {},
): HistoricalPatternMemoryRecord {
  const obs = createPatternObservationFixture(overrides);
  const id = derivePatternMemoryIdentity(obs);
  return {
    observationId: id.observationId,
    observationKey: id.observationKey,
    identityHash: id.identityHash,
    observation: obs,
    identity: id.canonical as HistoricalPatternMemoryRecord['identity'],
    storedAt: '2026-10-04T10:15:01.000Z',
    vectorIndex: {
      status: 'INDEXED',
      pointId: id.qdrantPointId,
      collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
      lastIndexedAt: '2026-10-04T10:15:02.000Z',
      lastError: null,
    },
  };
}

function candle(timestamp: string, close: number): PatternDatasetCandle {
  return {
    symbol: 'RELIANCE',
    exchange: 'NSE',
    assetType: 'EQUITY',
    currency: 'INR',
    timeframe: '5M',
    source: 'fixture.market',
    timestamp,
    open: close - 0.5,
    high: close + 1,
    low: close - 1,
    close,
    volume: 1_000,
  };
}

const OBS_TIME = '2026-10-04T10:15:00.000Z';
const ENTRY_PRICE = 2500;

// Future candles at T+1, T+2, T+3, T+4, T+5 (each 5 min)
const FUTURE_CANDLES: PatternDatasetCandle[] = [
  candle('2026-10-04T10:20:00.000Z', 2510),  // T+1
  candle('2026-10-04T10:25:00.000Z', 2520),  // T+2
  candle('2026-10-04T10:30:00.000Z', 2530),  // T+3
  candle('2026-10-04T10:35:00.000Z', 2540),  // T+4
  candle('2026-10-04T10:40:00.000Z', 2550),  // T+5
];

// Observation candle (at or before T0) must not be used as future data
const OBS_CANDLE = candle(OBS_TIME, ENTRY_PRICE);

const ALL_CANDLES: PatternDatasetCandle[] = [OBS_CANDLE, ...FUTURE_CANDLES];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('006D-2 PatternOutcomeEngine', () => {
  // --- Look-ahead protection (central boundary) --------------------------

  describe('look-ahead protection', () => {
    it('uses only candles STRICTLY AFTER the observation timestamp', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });

      const result = resolvePatternOutcomes(record, ALL_CANDLES, [1], THREE_CLASS_LABEL);

      // The T+1 candle close is 2510; outcome should not reference 2500 (obs)
      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].outcomeObservedAt).toBe('2026-10-04T10:20:00.000Z');
      }
    });

    it('excludes observations that have 0 future candles', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: '2026-10-04T10:50:00.000Z' },
        currentPrice: ENTRY_PRICE,
      });

      const result = resolvePatternOutcomes(record, ALL_CANDLES, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('INSUFFICIENT_FUTURE_CANDLES');
      }
    });

    it('uses the entry price from the 006B observation, not from any future candle', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });

      const result = resolvePatternOutcomes(record, FUTURE_CANDLES, [1], CONTINUOUS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        // (2510 - 2500) / 2500 * 100 = 0.4%
        expect(result.targets[0].forwardReturnPercentage).toBeCloseTo(0.4, 5);
      }
    });
  });

  // --- Multiple horizons -------------------------------------------------

  describe('multiple horizon windows', () => {
    it('produces one target per requested horizon', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });

      const result = resolvePatternOutcomes(record, FUTURE_CANDLES, [1, 3, 5], THREE_CLASS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets).toHaveLength(3);
        expect(result.targets[0].horizonBars).toBe(1);
        expect(result.targets[1].horizonBars).toBe(3);
        expect(result.targets[2].horizonBars).toBe(5);
      }
    });

    it('reports the correct outcomeObservedAt for each horizon', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });

      const result = resolvePatternOutcomes(record, FUTURE_CANDLES, [1, 3], THREE_CLASS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].outcomeObservedAt).toBe('2026-10-04T10:20:00.000Z');
        expect(result.targets[1].outcomeObservedAt).toBe('2026-10-04T10:30:00.000Z');
      }
    });
  });

  // --- Label classification ----------------------------------------------

  describe('label classification', () => {
    it('classifies a small positive return as NEUTRAL for three-class labels', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      // T+1 close = 2501 => +0.04% < 0.25% neutral band
      const closeCandles = [candle('2026-10-04T10:20:00.000Z', 2501)];

      const result = resolvePatternOutcomes(record, closeCandles, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].label).toBe('NEUTRAL');
      }
    });

    it('classifies a +0.5% return as UP for three-class labels', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      const closeCandles = [candle('2026-10-04T10:20:00.000Z', 2512.5)];

      const result = resolvePatternOutcomes(record, closeCandles, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].label).toBe('UP');
      }
    });

    it('classifies a -0.5% return as DOWN for three-class labels', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      const closeCandles = [candle('2026-10-04T10:20:00.000Z', 2487.5)];

      const result = resolvePatternOutcomes(record, closeCandles, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].label).toBe('DOWN');
      }
    });

    it('classifies +1.5% as STRONG_UP for five-class labels', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      const closeCandles = [candle('2026-10-04T10:20:00.000Z', 2537.5)];

      const result = resolvePatternOutcomes(record, closeCandles, [1], FIVE_CLASS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].label).toBe('STRONG_UP');
      }
    });

    it('classifies -1.5% as STRONG_DOWN for five-class labels', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      const closeCandles = [candle('2026-10-04T10:20:00.000Z', 2462.5)];

      const result = resolvePatternOutcomes(record, closeCandles, [1], FIVE_CLASS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].label).toBe('STRONG_DOWN');
      }
    });

    it('returns continuous percentage for CONTINUOUS_RETURN label kind', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      const closeCandles = [candle('2026-10-04T10:20:00.000Z', 2510)];

      const result = resolvePatternOutcomes(record, closeCandles, [1], CONTINUOUS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(typeof result.targets[0].label).toBe('number');
        expect(result.targets[0].label as number).toBeCloseTo(0.4, 5);
      }
    });
  });

  // --- MAE / MFE computation ---------------------------------------------

  describe('max adverse / favorable excursion', () => {
    it('computes MFE as the maximum high relative to entry', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      // Future candle has high=2520 => MFE = (2520-2500)/2500*100 = 0.8%
      const closeCandles = [
        { ...candle('2026-10-04T10:20:00.000Z', 2510), high: 2520, low: 2490 },
      ];

      const result = resolvePatternOutcomes(record, closeCandles, [1], CONTINUOUS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].maxFavorableExcursionPercentage).toBeCloseTo(0.8, 5);
      }
    });

    it('computes MAE as the minimum low relative to entry', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: 2500,
      });
      const closeCandles = [
        { ...candle('2026-10-04T10:20:00.000Z', 2510), high: 2520, low: 2480 },
      ];

      const result = resolvePatternOutcomes(record, closeCandles, [1], CONTINUOUS_LABEL);

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.targets[0].maxAdverseExcursionPercentage).toBeCloseTo(-0.8, 5);
      }
    });
  });

  // --- Identity matching -------------------------------------------------

  describe('identity matching', () => {
    it('rejects candles from a different symbol', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const tcsCandles = FUTURE_CANDLES.map((c) => ({ ...c, symbol: 'TCS' }));

      const result = resolvePatternOutcomes(record, tcsCandles, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('MISSING_OUTCOME_SERIES');
      }
    });

    it('rejects candles from a different exchange', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const bseCandles = FUTURE_CANDLES.map((c) => ({ ...c, exchange: 'BSE' }));

      const result = resolvePatternOutcomes(record, bseCandles, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
    });

    it('rejects candles from a different source provider', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const otherSource = FUTURE_CANDLES.map((c) => ({ ...c, source: 'other.provider' }));

      const result = resolvePatternOutcomes(record, otherSource, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
    });
  });

  // --- Candle validation -------------------------------------------------

  describe('outcome candle validation', () => {
    it('rejects duplicate timestamps in the candle series', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const duplicate = [
        candle('2026-10-04T10:20:00.000Z', 2510),
        candle('2026-10-04T10:20:00.000Z', 2510),
        candle('2026-10-04T10:25:00.000Z', 2520),
      ];

      const result = resolvePatternOutcomes(record, duplicate, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('INVALID_OUTCOME_SERIES');
      }
    });

    it('rejects candles with non-positive prices', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const badPrice = [
        { ...candle('2026-10-04T10:20:00.000Z', 0), close: 0, open: 0, high: 0, low: 0 },
      ];

      const result = resolvePatternOutcomes(record, badPrice, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
    });

    it('rejects candles where high < close (impossible OHLCV)', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const bad = [
        { ...candle('2026-10-04T10:20:00.000Z', 2510), high: 2500, low: 2495 },
      ];

      const result = resolvePatternOutcomes(record, bad, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
    });

    it('rejects candles with NaN OHLCV fields', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const bad = [
        { ...candle('2026-10-04T10:20:00.000Z', 2510), close: NaN },
      ];

      const result = resolvePatternOutcomes(record, bad, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
    });

    it('rejects a non-contiguous (gapped) future candle series', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME },
        currentPrice: ENTRY_PRICE,
      });
      const gapped = [
        candle('2026-10-04T10:20:00.000Z', 2510),  // T+1 ok
        candle('2026-10-04T10:30:00.000Z', 2530),  // T+3 — gap at T+2
        candle('2026-10-04T10:35:00.000Z', 2540),
      ];

      const result = resolvePatternOutcomes(record, gapped, [3], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('NON_CONTIGUOUS_FUTURE_CANDLES');
      }
    });
  });

  // --- Observation validity ----------------------------------------------

  describe('observation validity', () => {
    it('rejects an observation with no usable entry price', () => {
      const obs = createPatternObservationFixture();
      const record = makeRecord();
      // Patch currentPrice out
      (record.observation as any).currentPrice = undefined;

      const result = resolvePatternOutcomes(record, FUTURE_CANDLES, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('INVALID_OBSERVATION');
      }
    });

    it('rejects an observation with a zero entry price', () => {
      const record = makeRecord({ currentPrice: 0 });

      const result = resolvePatternOutcomes(record, FUTURE_CANDLES, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
    });

    it('rejects an observation with an invalid timestamp', () => {
      const record = makeRecord();
      (record.identity as any).timestamp = 'not-a-date';

      const result = resolvePatternOutcomes(record, FUTURE_CANDLES, [1], THREE_CLASS_LABEL);

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('INVALID_OBSERVATION');
      }
    });
  });

  // --- Unsupported interval ----------------------------------------------

  describe('unsupported interval', () => {
    it('reports INVALID_OUTCOME_SERIES for an unknown timeframe', () => {
      const record = makeRecord({
        identity: { ...createPatternObservationFixture().identity, timestamp: OBS_TIME, timeframe: '2H' as any },
        currentPrice: ENTRY_PRICE,
      });
      const matchingCandle: PatternDatasetCandle = {
        symbol: 'RELIANCE',
        exchange: 'NSE',
        assetType: 'EQUITY',
        currency: 'INR',
        timeframe: '2H' as any,
        source: 'fixture.market',
        timestamp: '2026-10-04T12:15:00.000Z',
        open: 2509.5,
        high: 2511,
        low: 2509,
        close: 2510,
        volume: 1_000,
      };
      const result = resolvePatternOutcomes(record, [matchingCandle], [1], THREE_CLASS_LABEL);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('INVALID_OUTCOME_SERIES');
      }
    });
  });
});
