import { BadRequestException } from '@nestjs/common';

import { MultiTimeframeService } from './multi-timeframe.service';
import { TimeframeAlignmentService } from './alignment/timeframe-alignment.service';
import { TimeframeAnalysisService } from './analysis/timeframe-analysis.service';
import { TimeframeConfluenceService } from './confluence/timeframe-confluence.service';
import { TimeframeService } from './timeframe/timeframe.service';
import { MarketRegimeDetectionService } from '../../market-regime/market-regime-detection.service';
import { MarketSnapshot } from '../../domain/market.types';

describe('MultiTimeframeService', () => {
  const timeframeService =
    new TimeframeService();

  const service =
    new MultiTimeframeService(
      new TimeframeAlignmentService(
        timeframeService,
      ),
      new TimeframeAnalysisService(
        new MarketRegimeDetectionService(),
      ),
      new TimeframeConfluenceService(
        timeframeService,
      ),
    );

  const snapshot = (
    interval:
      | '5M'
      | '15M'
      | '1H'
      | '1D',
    closes: number[],
    latestHour: number,
  ): MarketSnapshot => ({
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'TEST',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval,
    candles: closes.map(
      (close, index) => ({
        timestamp: new Date(
          Date.UTC(
            2026,
            8,
            28,
            latestHour,
            index,
          ),
        ).toISOString(),
        open: close - 1,
        high: close + 1,
        low: close - 2,
        close,
        volume: 1000 + index * 100,
      }),
    ),
    source: 'TEST',
    fetchedAt:
      '2026-09-28T12:00:00.000Z',
    dataQuality: {
      valid: true,
      score: 100,
      issues: [],
    },
  });

  it('analyzes multiple timeframes as one evidence set', () => {
    const result =
      service.analyze([
        snapshot(
          '1D',
          [
            100, 101, 102, 103, 104,
            105, 106, 107, 108, 110,
          ],
          0,
        ),
        snapshot(
          '1H',
          [
            100, 101, 102, 103, 104,
            105, 106, 107, 108, 110,
          ],
          10,
        ),
        snapshot(
          '15M',
          [
            110, 109, 108, 107, 106,
            105, 104, 103, 102, 100,
          ],
          10,
        ),
      ]);

    expect(result.intervals).toEqual([
      '1D',
      '1H',
      '15M',
    ]);

    expect(result.analyses).toHaveLength(3);
    expect(result.alignment).toHaveLength(3);
    expect(result.confluence.state).toBe(
      'CONFLICTING',
    );
  });

  it('rejects empty timeframe input', () => {
    expect(() =>
      service.analyze([]),
    ).toThrow(BadRequestException);
  });

  it('rejects duplicate timeframes', () => {
    expect(() =>
      service.analyze([
        snapshot(
          '1H',
          [100, 101],
          10,
        ),
        snapshot(
          '1H',
          [100, 101],
          10,
        ),
      ]),
    ).toThrow(
      'Duplicate market timeframes are not allowed.',
    );
  });

  it('rejects invalid candle timestamps', () => {
    const invalid =
      snapshot(
        '1H',
        [100, 101],
        10,
      );

    invalid.candles[0].timestamp =
      'invalid';

    expect(() =>
      service.analyze([invalid]),
    ).toThrow(
      'Invalid candle timestamp detected for 1H.',
    );
  });

  it('ignores TICK for candle-based multi-timeframe analysis', () => {
    const tickSnapshot = {
      instrument: {
        symbol: 'TEST_ASSET',
        exchange: 'TEST',
        assetType: 'EQUITY' as const,
        currency: 'INR',
      },
      interval: 'TICK' as const,
      candles: [],
      source: 'TEST',
      fetchedAt:
        '2026-09-28T12:00:00.000Z',
    };

    const result =
      service.analyze([
        tickSnapshot,
      ]);

    expect(result.intervals).toEqual([]);
    expect(result.analyses).toEqual([]);
    expect(
      result.confluence.state,
    ).toBe('INSUFFICIENT');
  });
});
