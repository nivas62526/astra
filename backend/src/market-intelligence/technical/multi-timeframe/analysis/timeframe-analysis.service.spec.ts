import { TimeframeAnalysisService } from './timeframe-analysis.service';
import { MarketRegimeDetectionService } from '../../../market-regime/market-regime-detection.service';
import { MarketSnapshot } from '../../../domain/market.types';

describe('TimeframeAnalysisService', () => {
  const service =
    new TimeframeAnalysisService(
      new MarketRegimeDetectionService(),
    );

  const createSnapshot = (
    interval:
      | '5M'
      | '15M'
      | '1H'
      | '1D',
    closes: number[],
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

  it('derives bullish trend evidence from the existing regime engine', () => {
    const result = service.analyze(
      createSnapshot(
        '1H',
        [
          100, 101, 102, 103, 104,
          105, 106, 107, 108, 110,
        ],
      ),
    );

    expect(result.interval).toBe('1H');
    expect(result.trend).toBe('BULLISH');
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.dataQualityScore).toBe(100);
    expect(result.evidenceCount).toBe(10);
  });

  it('caps confidence by data quality', () => {
    const snapshot =
      createSnapshot(
        '1D',
        [
          100, 101, 102, 103, 104,
          105, 106, 107, 108, 110,
        ],
      );

    snapshot.dataQuality = {
      valid: true,
      score: 40,
      issues: [],
    };

    const result =
      service.analyze(snapshot);

    expect(result.confidence).toBe(40);
  });

  it('returns insufficient evidence for empty candles', () => {
    const snapshot =
      createSnapshot('15M', []);

    const result =
      service.analyze(snapshot);

    expect(result.trend).toBe('NEUTRAL');
    expect(result.confidence).toBe(0);
    expect(result.evidenceCount).toBe(0);
  });
});

