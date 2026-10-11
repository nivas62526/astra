import { TimeframeService } from './timeframe/timeframe.service';

describe('TimeframeService', () => {
  const service = new TimeframeService();

  it('returns the configured timeframe definition', () => {
    const result = service.get('1H');

    expect(result.durationMinutes).toBe(60);
    expect(result.category).toBe('INTRADAY');
    expect(result.candleBased).toBe(true);
  });

  it('sorts timeframes from lower to higher timeframe', () => {
    expect(
      service.sort([
        '1D',
        '5M',
        '1H',
        '1M',
      ]),
    ).toEqual([
      '1M',
      '5M',
      '1H',
      '1D',
    ]);
  });

  it('identifies higher and lower timeframes', () => {
    expect(
      service.isHigher('1D', '1H'),
    ).toBe(true);

    expect(
      service.isLower('5M', '1H'),
    ).toBe(true);
  });

  it('rejects unsupported timeframes', () => {
    expect(() =>
      service.get('4H' as never),
    ).toThrow(
      'Unsupported market timeframe: 4H',
    );
  });

  it('marks TICK as non-candle based', () => {
    expect(
      service.get('TICK').candleBased,
    ).toBe(false);
  });
});
