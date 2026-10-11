import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { assertValidPatternObservation } from '../features/pattern-observation.validator';
import { HistoricalPatternMemoryRecord } from '../memory/pattern-memory.types';
import {
  PatternDataset,
  PatternDatasetCandle,
  PatternDatasetConfig,
  PatternDatasetExclusion,
  PatternDatasetMetadata,
  PatternDatasetSample,
  PatternDatasetSplit,
  PatternDatasetSplitName,
} from './pattern-dataset.types';
import { resolvePatternOutcomes } from './pattern-outcome.engine';

/**
 * 006D turns immutable 006C records into in-memory training/evaluation
 * datasets. It deliberately does not train or score a model and does not
 * mutate source observations.
 */
@Injectable()
export class PatternDatasetGenerator {
  generate(
    records: readonly HistoricalPatternMemoryRecord[],
    candles: readonly PatternDatasetCandle[],
    config: PatternDatasetConfig,
  ): PatternDataset {
    validateConfig(config);

    const samples: PatternDatasetSample[] = [];
    const exclusions: PatternDatasetExclusion[] = [];
    const processedIds = new Set<string>();

    for (const record of [...records].sort(compareRecords)) {
      if (processedIds.has(record.observationId)) {
        exclusions.push({
          observationId: record.observationId,
          reason: 'DUPLICATE_OBSERVATION',
          detail: 'Duplicate observation ID supplied to dataset generation.',
        });
        continue;
      }
      processedIds.add(record.observationId);

      const exclusion = this.exclusionForRecord(record, config);
      if (exclusion) {
        exclusions.push(exclusion);
        continue;
      }

      try {
        // Repeat the temporal contract check at the dataset boundary. Historic
        // data may have been imported before a future version tightened it.
        assertValidPatternObservation(record.observation);
      } catch (error) {
        exclusions.push({
          observationId: record.observationId,
          reason: 'INVALID_OBSERVATION',
          detail: error instanceof Error ? error.message : 'Invalid observation.',
        });
        continue;
      }

      const outcome = resolvePatternOutcomes(
        record,
        candles,
        config.horizons,
        config.label,
      );

      if (!outcome.valid) {
        exclusions.push({
          observationId: record.observationId,
          reason: outcome.reason,
          detail: outcome.detail,
        });
        continue;
      }

      samples.push({
        observationId: record.observationId,
        observationKey: record.observationKey,
        observedAt: record.identity.timestamp,
        symbol: record.identity.symbol,
        exchange: record.identity.exchange,
        assetType: record.identity.assetType,
        currency: record.identity.currency,
        timeframe: record.identity.timeframe,
        source: record.identity.source,
        // Copies make the output immutable relative to caller mutation and
        // intentionally omit price paths/outcomes from the feature section.
        featureNames: Object.freeze([...record.observation.featureVector.names]),
        featureValues: Object.freeze([...record.observation.featureVector.values]),
        featureAvailability: Object.freeze([
          ...record.observation.featureVector.availability,
        ]),
        targets: Object.freeze(outcome.targets.map((target) => Object.freeze({ ...target }))),
      });
    }

    const split = splitByTime(samples, config);
    const fingerprint = fingerprintDataset(samples, exclusions, config);
    const metadata: PatternDatasetMetadata = {
      datasetId: `PDS-${fingerprint.slice(0, 24)}`,
      fingerprint,
      contractVersion: '006D-1.0',
      schemaVersion: '006D-SCHEMA-1',
      compatibility: config.compatibility,
      label: config.label,
      horizons: [...config.horizons],
      quality: config.quality,
      split: config.split,
      createdAt: new Date().toISOString(),
      sourceRecordCount: records.length,
      sampleCount: samples.length,
      excludedCount: exclusions.length,
    };

    return Object.freeze({
      metadata: Object.freeze(metadata),
      train: createSplit('TRAIN', split.TRAIN),
      validation: createSplit('VALIDATION', split.VALIDATION),
      test: createSplit('TEST', split.TEST),
      exclusions: Object.freeze(exclusions.map((entry) => Object.freeze({ ...entry }))),
    });
  }

  private exclusionForRecord(
    record: HistoricalPatternMemoryRecord,
    config: PatternDatasetConfig,
  ): PatternDatasetExclusion | null {
    const observation = record.observation;
    const expected = config.compatibility;

    if (
      observation.contractVersion !== expected.contractVersion ||
      observation.metadata.snapshotVersion !== expected.snapshotVersion ||
      observation.metadata.vectorVersion !== expected.vectorVersion ||
      observation.metadata.featureVocabularyVersion !== expected.featureVocabularyVersion
    ) {
      return {
        observationId: record.observationId,
        reason: 'INCOMPATIBLE_VERSION',
        detail: 'Observation does not match the dataset compatibility contract.',
      };
    }

    if (config.quality.requireValidQuality && !observation.quality.valid) {
      return {
        observationId: record.observationId,
        reason: 'QUALITY_INVALID',
        detail: 'Observation quality is not valid.',
      };
    }
    if (observation.quality.featureCoverage < config.quality.minimumFeatureCoverage) {
      return {
        observationId: record.observationId,
        reason: 'FEATURE_COVERAGE_TOO_LOW',
        detail: `Feature coverage ${observation.quality.featureCoverage} is below ${config.quality.minimumFeatureCoverage}.`,
      };
    }
    if (config.quality.rejectInvalidFeatures && observation.quality.invalidFeatureCount > 0) {
      return {
        observationId: record.observationId,
        reason: 'INVALID_FEATURES',
        detail: `Observation has ${observation.quality.invalidFeatureCount} invalid features.`,
      };
    }
    if (config.quality.rejectStaleData && observation.quality.staleData) {
      return {
        observationId: record.observationId,
        reason: 'STALE_OBSERVATION',
        detail: 'Observation uses stale market data.',
      };
    }

    return null;
  }
}

function validateConfig(config: PatternDatasetConfig): void {
  if (
    !Array.isArray(config.horizons) ||
    config.horizons.length === 0 ||
    config.horizons.some((value) => !Number.isInteger(value) || value < 1) ||
    new Set(config.horizons).size !== config.horizons.length
  ) {
    throw new Error('006D horizons must be unique positive integers.');
  }
  if (config.horizons.length > 20 || Math.max(...config.horizons) > 10_000) {
    throw new Error('006D horizons exceed the safe dataset limit.');
  }
  if (
    !Number.isFinite(config.quality.minimumFeatureCoverage) ||
    config.quality.minimumFeatureCoverage < 0 ||
    config.quality.minimumFeatureCoverage > 1
  ) {
    throw new Error('006D minimum feature coverage must be within [0, 1].');
  }
  const ratioSum =
    config.split.trainRatio +
    config.split.validationRatio +
    config.split.testRatio;
  if (
    [config.split.trainRatio, config.split.validationRatio, config.split.testRatio].some(
      (value) => !Number.isFinite(value) || value < 0,
    ) ||
    Math.abs(ratioSum - 1) > 1e-9 ||
    config.split.trainRatio === 0
  ) {
    throw new Error('006D time split ratios must be non-negative, sum to one, and retain training data.');
  }
  if (
    config.label.neutralBandPercentage !== undefined &&
    (!Number.isFinite(config.label.neutralBandPercentage) || config.label.neutralBandPercentage < 0)
  ) {
    throw new Error('006D neutral label band must be a non-negative percentage.');
  }
  if (
    config.label.strongBandPercentage !== undefined &&
    (!Number.isFinite(config.label.strongBandPercentage) || config.label.strongBandPercentage < 0)
  ) {
    throw new Error('006D strong label band must be a non-negative percentage.');
  }
  if (
    config.label.kind !== 'CONTINUOUS_RETURN' &&
    config.label.kind !== 'THREE_CLASS' &&
    config.label.kind !== 'FIVE_CLASS'
  ) {
    throw new Error('006D label kind is unsupported.');
  }
  if (
    config.label.kind === 'FIVE_CLASS' &&
    (config.label.strongBandPercentage ??
      Math.max(1, (config.label.neutralBandPercentage ?? 0.25) * 2)) <=
      (config.label.neutralBandPercentage ?? 0.25)
  ) {
    throw new Error('006D five-class strong band must exceed the neutral band.');
  }
}

function splitByTime(
  samples: readonly PatternDatasetSample[],
  config: PatternDatasetConfig,
): Record<PatternDatasetSplitName, PatternDatasetSample[]> {
  const result: Record<PatternDatasetSplitName, PatternDatasetSample[]> = {
    TRAIN: [],
    VALIDATION: [],
    TEST: [],
  };
  const groups = new Map<string, PatternDatasetSample[]>();
  for (const sample of [...samples].sort(compareSamples)) {
    const group = groups.get(sample.observedAt) ?? [];
    group.push(sample);
    groups.set(sample.observedAt, group);
  }

  const timestamps = [...groups.keys()].sort();
  const total = samples.length;
  const trainTarget = total * config.split.trainRatio;
  const validationTarget = total * (config.split.trainRatio + config.split.validationRatio);
  let assigned = 0;

  for (const timestamp of timestamps) {
    const group = groups.get(timestamp)!;
    let split: PatternDatasetSplitName;
    if (assigned < trainTarget || result.TRAIN.length === 0) {
      split = 'TRAIN';
    } else if (assigned < validationTarget || result.VALIDATION.length === 0) {
      split = 'VALIDATION';
    } else {
      split = 'TEST';
    }
    result[split].push(...group);
    assigned += group.length;
  }

  return result;
}

function createSplit(
  name: PatternDatasetSplitName,
  samples: readonly PatternDatasetSample[],
): PatternDatasetSplit {
  const ordered = samples.map((sample) => Object.freeze({ ...sample }));
  return Object.freeze({
    name,
    samples: Object.freeze(ordered),
    observedFrom: ordered[0]?.observedAt ?? null,
    observedTo: ordered[ordered.length - 1]?.observedAt ?? null,
  });
}

function fingerprintDataset(
  samples: readonly PatternDatasetSample[],
  exclusions: readonly PatternDatasetExclusion[],
  config: PatternDatasetConfig,
): string {
  const serializable = {
    config,
    samples: [...samples].sort(compareSamples),
    exclusions: [...exclusions].sort((left, right) =>
      left.observationId.localeCompare(right.observationId) || left.reason.localeCompare(right.reason),
    ),
  };

  return createHash('sha256')
    .update(stableStringify(serializable), 'utf8')
    .digest('hex');
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${stableStringify(child)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function compareRecords(
  left: HistoricalPatternMemoryRecord,
  right: HistoricalPatternMemoryRecord,
): number {
  return (
    left.identity.timestamp.localeCompare(right.identity.timestamp) ||
    left.observationId.localeCompare(right.observationId)
  );
}

function compareSamples(
  left: PatternDatasetSample,
  right: PatternDatasetSample,
): number {
  return (
    left.observedAt.localeCompare(right.observedAt) ||
    left.observationId.localeCompare(right.observationId)
  );
}
