import { ForecastCalibrationService } from './forecast-calibration.service';

describe('ForecastCalibrationService', () => {
  const record = (id: string, overrides: Record<string, unknown> = {}) => ({
    forecastId: id,
    instrumentId: 'NSE:TEST',
    horizon: 'SHORT_TERM',
    eventDefinition: 'close_above_open',
    modelVersion: 'model-1',
    predictedProbability: 0.7,
    forecastedAt: '2026-10-01T10:00:00.000Z',
    inputAvailableAt: '2026-10-01T09:59:00.000Z',
    outcomeObservedAt: '2026-10-02T10:00:00.000Z',
    outcome: true,
    regime: 'BULLISH_TREND',
    ...overrides,
  });

  it('calculates calibration only from outcome-linked point-in-time forecasts', () => {
    const result = new ForecastCalibrationService().evaluate({
      evaluatedAt: '2026-10-03T00:00:00.000Z',
      minimumSamples: 2,
      records: [record('one'), record('two', { outcome: false })],
    });
    expect(result).toMatchObject({
      status: 'CALIBRATED',
      eligibleSampleCount: 2,
      brierScore: 0.29,
    });
    expect(result.reliability[0]).toMatchObject({
      lower: 0.7,
      upper: 0.8,
      count: 2,
      observedFrequency: 0.5,
    });
  });

  it('rejects future leakage and never counts the record', () => {
    const result = new ForecastCalibrationService().evaluate({
      evaluatedAt: '2026-10-03T00:00:00.000Z',
      records: [
        record('leak', { inputAvailableAt: '2026-10-01T10:01:00.000Z' }),
      ],
    });
    expect(result.status).toBe('NOT_CALIBRATED');
    expect(result.excluded).toEqual([
      {
        forecastId: 'leak',
        reason:
          'Input became available after the forecast time (future leakage).',
      },
    ]);
  });

  it('returns provisional instead of calibrated status for tiny samples', () => {
    const result = new ForecastCalibrationService().evaluate({
      evaluatedAt: '2026-10-03T00:00:00.000Z',
      minimumSamples: 100,
      records: [record('one')],
    });
    expect(result.status).toBe('PROVISIONAL');
  });
});
