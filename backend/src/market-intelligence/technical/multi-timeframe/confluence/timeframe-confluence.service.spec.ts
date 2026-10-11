import { TimeframeConfluenceService } from './timeframe-confluence.service';
import { TimeframeService } from '../timeframe/timeframe.service';
import { TimeframeAnalysis } from '../analysis/timeframe-analysis.types';

describe('TimeframeConfluenceService', () => {
  const service =
    new TimeframeConfluenceService(
      new TimeframeService(),
    );

  const analysis = (
    interval:
      | '1M'
      | '5M'
      | '15M'
      | '30M'
      | '1H'
      | '1D'
      | '1W',
    trend:
      | 'BULLISH'
      | 'BEARISH'
      | 'NEUTRAL',
    confidence = 80,
  ): TimeframeAnalysis => ({
    interval,
    trend,
    confidence,
    dataQualityScore: 100,
    latestTimestamp:
      '2026-09-28T10:00:00.000Z',
    evidenceCount: 20,
  });

  it('returns insufficient for no analyses', () => {
    const result =
      service.calculate([]);

    expect(result.state).toBe(
      'INSUFFICIENT',
    );
    expect(result.agreementScore).toBe(0);
  });

  it('detects aligned bullish timeframes', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH'),
        analysis('1H', 'BULLISH'),
        analysis('15M', 'BULLISH'),
        analysis('5M', 'NEUTRAL'),
      ]);

    expect(result.state).toBe('ALIGNED');
    expect(result.dominantTrend).toBe(
      'BULLISH',
    );
    expect(
      result.agreementScore,
    ).toBe(75);
    expect(
      result.weightedAgreementScore,
    ).toBe(75);
  });

  it('detects aligned bearish timeframes', () => {
    const result =
      service.calculate([
        analysis('1D', 'BEARISH'),
        analysis('1H', 'BEARISH'),
        analysis('15M', 'BEARISH'),
        analysis('5M', 'NEUTRAL'),
      ]);

    expect(result.state).toBe('ALIGNED');
    expect(result.dominantTrend).toBe(
      'BEARISH',
    );
  });

  it('detects true bullish-bearish conflict', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH', 90),
        analysis('1H', 'BULLISH', 80),
        analysis('15M', 'BEARISH', 70),
        analysis('5M', 'BEARISH', 60),
      ]);

    expect(result.state).toBe(
      'CONFLICTING',
    );
    expect(
      result.bullishTimeframes,
    ).toEqual(['1D', '1H']);
    expect(
      result.bearishTimeframes,
    ).toEqual(['15M', '5M']);
    expect(
      result.conflicts,
    ).toHaveLength(4);
  });

  it('detects mixed evidence when no direct bullish-bearish conflict exists', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH', 60),
        analysis('1H', 'NEUTRAL', 60),
        analysis('15M', 'NEUTRAL', 60),
        analysis('5M', 'BEARISH', 10),
      ]);

    expect(result.state).toBe(
      'CONFLICTING',
    );
  });

  it('preserves individual timeframe evidence', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH', 91),
        analysis('1H', 'BEARISH', 42),
      ]);

    expect(
      result.bullishTimeframes,
    ).toContain('1D');
    expect(
      result.bearishTimeframes,
    ).toContain('1H');
    expect(
      result.weightedAgreementScore,
    ).toBeGreaterThan(50);
  });
});
