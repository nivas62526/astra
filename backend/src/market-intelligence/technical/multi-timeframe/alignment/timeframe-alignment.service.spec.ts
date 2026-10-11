import { TimeframeAlignmentService } from './timeframe-alignment.service';
import { TimeframeService } from '../timeframe/timeframe.service';

describe('TimeframeAlignmentService', () => {
  const service =
    new TimeframeAlignmentService(
      new TimeframeService(),
    );

  it('marks compatible timeframe timestamps as aligned', () => {
    const result = service.align([
      {
        interval: '1H',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:01:00.000Z',
      },
      {
        interval: '15M',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:01:00.000Z',
      },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0].status).toBe('ALIGNED');
    expect(result[1].status).toBe('ALIGNED');
  });

  it('allows normal higher-timeframe age within its candle duration', () => {
    const result = service.align([
      {
        interval: '1D',
        latestTimestamp:
          '2026-09-28T00:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
      {
        interval: '1H',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
    ]);

    const daily =
      result.find(
        (item) =>
          item.interval === '1D',
      );

    expect(daily?.status).toBe(
      'ALIGNED',
    );
  });

  it('marks materially older timeframe data as stale', () => {
    const result = service.align([
      {
        interval: '5M',
        latestTimestamp:
          '2026-09-28T08:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
      {
        interval: '1H',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
    ]);

    const fiveMinute =
      result.find(
        (item) =>
          item.interval === '5M',
      );

    expect(
      fiveMinute?.status,
    ).toBe('STALE');
  });

  it('marks missing timestamps as missing', () => {
    const result = service.align([
      {
        interval: '1H',
        latestTimestamp: null,
        fetchedAt: null,
      },
    ]);

    expect(result[0].status).toBe(
      'MISSING',
    );
  });

  it('marks malformed timestamps as invalid', () => {
    const result = service.align([
      {
        interval: '1H',
        latestTimestamp: 'not-a-date',
        fetchedAt: null,
      },
    ]);

    expect(result[0].status).toBe(
      'INVALID',
    );
  });

  it('ignores TICK in candle alignment', () => {
    const result = service.align([
      {
        interval: 'TICK',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
    ]);

    expect(result).toEqual([]);
  });
});
