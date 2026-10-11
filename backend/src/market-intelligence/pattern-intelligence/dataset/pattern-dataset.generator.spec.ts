import {
  HistoricalPatternMemoryRecord,
  PATTERN_MEMORY_CONTRACT_VERSION,
  PATTERN_MEMORY_QDRANT_COLLECTION,
  PATTERN_MEMORY_SCHEMA_VERSION,
  PATTERN_MEMORY_VECTOR_VERSION,
} from '../memory/pattern-memory.types';
import { derivePatternMemoryIdentity } from '../memory/pattern-memory.identity';
import { createPatternObservationFixture } from '../memory/pattern-memory.fixture';
import { PatternDatasetGenerator } from './pattern-dataset.generator';
import {
  PatternDatasetCandle,
  PatternDatasetConfig,
} from './pattern-dataset.types';

function memoryRecord(
  timestamp: string,
  overrides: Record<string, unknown> = {},
): HistoricalPatternMemoryRecord {
  const base = createPatternObservationFixture();
  const observation = createPatternObservationFixture({
    ...overrides,
    identity: {
      ...base.identity,
      ...(overrides.identity as Record<string, unknown> ?? {}),
        timestamp,
    },
  });
  const identity = derivePatternMemoryIdentity(observation);

  return {
    observationId: identity.observationId,
    observationKey: identity.observationKey,
    identityHash: identity.identityHash,
    observation,
    identity: identity.canonical as HistoricalPatternMemoryRecord['identity'],
    storedAt: '2026-10-04T10:15:01.000Z',
    vectorIndex: {
      status: 'INDEXED',
      pointId: identity.qdrantPointId,
      collectionName: PATTERN_MEMORY_QDRANT_COLLECTION,
      lastIndexedAt: '2026-10-04T10:15:02.000Z',
      lastError: null,
    },
  };
}

function candle(
  timestamp: string,
  close: number,
): PatternDatasetCandle {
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

const config: PatternDatasetConfig = {
  compatibility: {
    contractVersion: '006A-1.0',
    snapshotVersion: '006B-SNAPSHOT-1',
    vectorVersion: '006A-VECTOR-1',
    featureVocabularyVersion: '006B-FEATURE-REGISTRY-1',
  },
  horizons: [1, 3],
  label: {
    kind: 'THREE_CLASS',
    neutralBandPercentage: 0.25,
  },
  quality: {
    requireValidQuality: true,
    minimumFeatureCoverage: 1,
    rejectInvalidFeatures: true,
    rejectStaleData: true,
  },
  split: {
    trainRatio: 0.5,
    validationRatio: 0.25,
    testRatio: 0.25,
  },
};

const fullCandles = [
  candle('2026-10-04T10:05:00.000Z', 2501),
  candle('2026-10-04T10:10:00.000Z', 2502),
  candle('2026-10-04T10:15:00.000Z', 2503),
  candle('2026-10-04T10:20:00.000Z', 2504),
  candle('2026-10-04T10:25:00.000Z', 2505),
  candle('2026-10-04T10:30:00.000Z', 2506),
  candle('2026-10-04T10:35:00.000Z', 2507),
];

describe('006D PatternDatasetGenerator', () => {
  let generator: PatternDatasetGenerator;

  beforeEach(() => {
    generator = new PatternDatasetGenerator();
  });

  it('builds a time-split, multi-horizon dataset from historical observations', () => {
    const records = [
      memoryRecord('2026-10-04T10:00:00.000Z'),
      memoryRecord('2026-10-04T10:05:00.000Z'),
      memoryRecord('2026-10-04T10:10:00.000Z'),
      memoryRecord('2026-10-04T10:15:00.000Z'),
    ];

    const dataset = generator.generate(records, fullCandles, config);

    expect(dataset.metadata.sampleCount).toBe(4);
    expect(dataset.metadata.excludedCount).toBe(0);
    expect(dataset.train.samples).toHaveLength(2);
    expect(dataset.validation.samples).toHaveLength(1);
    expect(dataset.test.samples).toHaveLength(1);
    expect(dataset.train.samples[0].targets).toHaveLength(2);
    expect(dataset.train.samples[0].targets[0]).toMatchObject({
      horizonBars: 1,
      forwardReturnPercentage: 0.04,
      label: 'NEUTRAL',
    });
    expect(dataset.train.samples[0].targets[1]).toMatchObject({
      horizonBars: 3,
      forwardReturnPercentage: 0.12,
      label: 'NEUTRAL',
    });
  });

  it('only emits frozen observation features, never future candles or outcomes', () => {
    const dataset = generator.generate(
      [memoryRecord('2026-10-04T10:00:00.000Z')],
      fullCandles,
      { ...config, horizons: [1] },
    );
    const sample = dataset.train.samples[0];

    expect(sample.featureValues).toHaveLength(55);
    expect(Object.keys(sample)).not.toEqual(
      expect.arrayContaining([
        'currentPrice',
        'candles',
        'technicalEvidence',
        'forwardReturnPercentage',
      ]),
    );
    expect(sample.targets[0].outcomeObservedAt).toBe(
      '2026-10-04T10:05:00.000Z',
    );
  });

  it('supports continuous, three-class, and five-class labels without changing the features', () => {
    const record = memoryRecord('2026-10-04T10:00:00.000Z');
    const continuous = generator.generate([record], fullCandles, {
      ...config,
      horizons: [1],
      label: { kind: 'CONTINUOUS_RETURN' },
    });
    const fiveClass = generator.generate([record], fullCandles, {
      ...config,
      horizons: [1],
      label: {
        kind: 'FIVE_CLASS',
        neutralBandPercentage: 0.01,
        strongBandPercentage: 0.03,
      },
    });

    expect(continuous.train.samples[0].targets[0].label).toBe(0.04);
    expect(fiveClass.train.samples[0].targets[0].label).toBe('STRONG_UP');
    expect(continuous.train.samples[0].featureValues).toEqual(
      fiveClass.train.samples[0].featureValues,
    );
  });

  it('excludes observations without enough future candles instead of fabricating labels', () => {
    const dataset = generator.generate(
      [memoryRecord('2026-10-04T10:25:00.000Z')],
      fullCandles,
      config,
    );

    expect(dataset.metadata.sampleCount).toBe(0);
    expect(dataset.exclusions[0]).toMatchObject({
      reason: 'INSUFFICIENT_FUTURE_CANDLES',
    });
  });

  it('rejects partial/gapped future history', () => {
    const dataset = generator.generate(
      [memoryRecord('2026-10-04T10:00:00.000Z')],
      [
        candle('2026-10-04T10:05:00.000Z', 2501),
        candle('2026-10-04T10:15:00.000Z', 2503),
        candle('2026-10-04T10:20:00.000Z', 2504),
      ],
      config,
    );

    expect(dataset.exclusions[0].reason).toBe(
      'NON_CONTIGUOUS_FUTURE_CANDLES',
    );
  });

  it('rejects duplicate or invalid outcome candles', () => {
    const duplicate = [
      candle('2026-10-04T10:05:00.000Z', 2501),
      candle('2026-10-04T10:05:00.000Z', 2501),
      candle('2026-10-04T10:10:00.000Z', 2502),
      candle('2026-10-04T10:15:00.000Z', 2503),
    ];
    const dataset = generator.generate(
      [memoryRecord('2026-10-04T10:00:00.000Z')],
      duplicate,
      config,
    );

    expect(dataset.exclusions[0].reason).toBe('INVALID_OUTCOME_SERIES');
  });

  it('records exclusion reasons for quality and version compatibility', () => {
    const stale = memoryRecord('2026-10-04T10:00:00.000Z', {
      quality: {
        ...createPatternObservationFixture().quality,
        staleData: true,
      },
    });
    const incompatible = memoryRecord('2026-10-04T10:05:00.000Z', {
      metadata: {
        ...createPatternObservationFixture().metadata,
        vectorVersion: '006A-VECTOR-2',
      },
    });

    const dataset = generator.generate([stale, incompatible], fullCandles, config);

    expect(dataset.exclusions.map((entry) => entry.reason)).toEqual(
      expect.arrayContaining(['STALE_OBSERVATION', 'INCOMPATIBLE_VERSION']),
    );
  });

  it('rejects leaked future fields even when source data bypassed 006C', () => {
    const leaky = memoryRecord('2026-10-04T10:00:00.000Z');
    (leaky.observation as any).outcomeClass = 'UP';

    const dataset = generator.generate([leaky], fullCandles, config);

    expect(dataset.exclusions[0].reason).toBe('INVALID_OBSERVATION');
  });

  it('deduplicates source records deterministically', () => {
    const item = memoryRecord('2026-10-04T10:00:00.000Z');
    const dataset = generator.generate([item, item], fullCandles, {
      ...config,
      horizons: [1],
    });

    expect(dataset.metadata.sampleCount).toBe(1);
    expect(dataset.exclusions[0].reason).toBe('DUPLICATE_OBSERVATION');
  });

  it('keeps equal timestamps in one time split and produces stable fingerprints', () => {
    const reliance = memoryRecord('2026-10-04T10:00:00.000Z');
    const tcs = memoryRecord('2026-10-04T10:00:00.000Z', {
      identity: {
        ...createPatternObservationFixture().identity,
        symbol: 'TCS',
      },
    });
    const tcsCandles = fullCandles.map((entry) => ({ ...entry, symbol: 'TCS' }));
    const records = [reliance, tcs];
    const first = generator.generate(records, [...fullCandles, ...tcsCandles], {
      ...config,
      horizons: [1],
    });
    const second = generator.generate([...records].reverse(), [...tcsCandles, ...fullCandles], {
      ...config,
      horizons: [1],
    });

    expect(first.metadata.fingerprint).toBe(second.metadata.fingerprint);
    const locations = [first.train, first.validation, first.test]
      .filter((split) => split.samples.length > 0)
      .map((split) => split.name);
    expect(locations).toHaveLength(1);
    expect(first.train.samples).toHaveLength(2);
  });

  it('validates unsafe configuration before accessing observations', () => {
    expect(() =>
      generator.generate([], [], {
        ...config,
        horizons: [0],
      }),
    ).toThrow('006D horizons');

    expect(() =>
      generator.generate([], [], {
        ...config,
        split: { trainRatio: 0.8, validationRatio: 0.2, testRatio: 0.2 },
      }),
    ).toThrow('split ratios');
  });
});
