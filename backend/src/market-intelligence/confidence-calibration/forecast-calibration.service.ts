import { Injectable } from '@nestjs/common';

import { CalibrationStatus } from './confidence-calibration.types';

export interface ForecastOutcomeRecord {
  readonly forecastId: string;
  readonly instrumentId: string;
  readonly horizon: string;
  readonly eventDefinition: string;
  readonly modelVersion: string;
  readonly predictedProbability: number;
  readonly forecastedAt: string;
  readonly inputAvailableAt: string;
  readonly outcomeObservedAt: string | null;
  readonly outcome: boolean | null;
  readonly regime: string | null;
}

export interface ForecastCalibrationRequest {
  readonly evaluatedAt: string;
  readonly records: readonly ForecastOutcomeRecord[];
  readonly minimumSamples?: number;
  readonly binCount?: number;
}

export interface ForecastCalibrationResult {
  readonly version: 'CCE-CALIBRATION-1.0';
  readonly status: CalibrationStatus;
  readonly eligibleSampleCount: number;
  readonly excluded: readonly {
    readonly forecastId: string;
    readonly reason: string;
  }[];
  readonly brierScore: number | null;
  readonly expectedCalibrationError: number | null;
  readonly reliability: readonly {
    readonly lower: number;
    readonly upper: number;
    readonly count: number;
    readonly meanForecast: number;
    readonly observedFrequency: number;
  }[];
  readonly coverage: number;
  readonly limitations: readonly string[];
}

@Injectable()
export class ForecastCalibrationService {
  evaluate(request: ForecastCalibrationRequest): ForecastCalibrationResult {
    const evaluatedAt = this.time(request.evaluatedAt);
    const excluded: { forecastId: string; reason: string }[] = [];
    const eligible: ForecastOutcomeRecord[] = [];
    for (const record of request.records) {
      const reason = this.invalid(record, evaluatedAt);
      if (reason) excluded.push({ forecastId: record.forecastId, reason });
      else eligible.push(record);
    }
    const minimumSamples = request.minimumSamples ?? 100;
    const bins = request.binCount ?? 10;
    if (!eligible.length)
      return this.result(
        'NOT_CALIBRATED',
        eligible,
        excluded,
        bins,
        request.records.length,
        ['No valid, outcome-linked forecast records are available.'],
      );
    const incompatible = new Set(
      eligible.map(
        (record) =>
          `${record.eventDefinition}|${record.horizon}|${record.modelVersion}`,
      ),
    );
    if (incompatible.size !== 1)
      return this.result(
        'INSUFFICIENT_DATA',
        eligible,
        excluded,
        bins,
        request.records.length,
        [
          'Calibration records must share one event definition, horizon, and model version.',
        ],
      );
    const status: CalibrationStatus =
      eligible.length >= minimumSamples ? 'CALIBRATED' : 'PROVISIONAL';
    return this.result(
      status,
      eligible,
      excluded,
      bins,
      request.records.length,
      status === 'PROVISIONAL'
        ? [
            `Only ${eligible.length} eligible samples are available; ${minimumSamples} are required for calibrated use.`,
          ]
        : [],
    );
  }

  private result(
    status: CalibrationStatus,
    records: readonly ForecastOutcomeRecord[],
    excluded: readonly { forecastId: string; reason: string }[],
    bins: number,
    total: number,
    limitations: readonly string[],
  ): ForecastCalibrationResult {
    const reliability = this.reliability(records, bins);
    const brierScore = records.length
      ? records.reduce(
          (sum, record) =>
            sum + (record.predictedProbability - (record.outcome ? 1 : 0)) ** 2,
          0,
        ) / records.length
      : null;
    const expectedCalibrationError = records.length
      ? reliability.reduce(
          (sum, bin) =>
            sum +
            (bin.count / records.length) *
              Math.abs(bin.meanForecast - bin.observedFrequency),
          0,
        )
      : null;
    return Object.freeze({
      version: 'CCE-CALIBRATION-1.0',
      status,
      eligibleSampleCount: records.length,
      excluded: Object.freeze(excluded),
      brierScore,
      expectedCalibrationError,
      reliability: Object.freeze(reliability),
      coverage: total ? records.length / total : 0,
      limitations: Object.freeze(limitations),
    });
  }

  private reliability(
    records: readonly ForecastOutcomeRecord[],
    binCount: number,
  ): ForecastCalibrationResult['reliability'] {
    const buckets = Array.from(
      { length: binCount },
      () => [] as ForecastOutcomeRecord[],
    );
    for (const record of records)
      buckets[
        Math.min(
          binCount - 1,
          Math.floor(record.predictedProbability * binCount),
        )
      ].push(record);
    return buckets
      .map((bucket, index) => ({ bucket, index }))
      .filter(({ bucket }) => bucket.length > 0)
      .map(({ bucket, index }) =>
        Object.freeze({
          lower: index / binCount,
          upper: (index + 1) / binCount,
          count: bucket.length,
          meanForecast:
            bucket.reduce(
              (sum, record) => sum + record.predictedProbability,
              0,
            ) / bucket.length,
          observedFrequency:
            bucket.filter((record) => record.outcome).length / bucket.length,
        }),
      );
  }

  private invalid(
    record: ForecastOutcomeRecord,
    evaluatedAt: number | null,
  ): string | null {
    const forecastedAt = this.time(record.forecastedAt);
    const inputAvailableAt = this.time(record.inputAvailableAt);
    const outcomeObservedAt = record.outcomeObservedAt
      ? this.time(record.outcomeObservedAt)
      : null;
    if (!record.forecastId || !record.eventDefinition || !record.modelVersion)
      return 'Required forecast identity or model fields are missing.';
    if (
      !Number.isFinite(record.predictedProbability) ||
      record.predictedProbability < 0 ||
      record.predictedProbability > 1
    )
      return 'Predicted probability is outside [0, 1].';
    if (
      forecastedAt === null ||
      inputAvailableAt === null ||
      !record.outcomeObservedAt ||
      outcomeObservedAt === null ||
      record.outcome === null
    )
      return 'Forecast or resolved-outcome timestamps are incomplete or invalid.';
    if (inputAvailableAt > forecastedAt)
      return 'Input became available after the forecast time (future leakage).';
    if (outcomeObservedAt <= forecastedAt)
      return 'Outcome was observed at or before forecast time (future leakage).';
    if (evaluatedAt === null || outcomeObservedAt > evaluatedAt)
      return 'Outcome was not available at evaluation time.';
    return null;
  }

  private time(value: string): number | null {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
}
