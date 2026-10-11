import { MarketDataQualityService } from '../data-quality/data-quality.service';
import type { MarketSnapshot } from '../domain/market.types';
import { CandlestickService } from '../technical/candlestick/candlestick.service';
import { ChartPatternService } from '../technical/chart-pattern/chart-pattern.service';
import { FibonacciSwingService } from '../technical/fibonacci/swing/fibonacci-swing.service';
import { MarketStructureService } from '../technical/market-structure/market-structure.service';
import { MomentumService } from '../technical/momentum/momentum.service';
import { TechnicalIntelligenceService } from '../technical/orchestration/technical-intelligence.service';
import { PriceTrendService } from '../technical/price/price-trend.service';
import { SupportResistanceService } from '../technical/support-resistance/support-resistance.service';
import { VolatilityService } from '../technical/volatility/volatility.service';
import { VolumeService } from '../technical/volume/volume.service';
import { BreakoutSweepService } from './algorithms/breakout-sweep.service';
import { LiquidityZoneService } from './algorithms/liquidity-zone.service';
import { StructureEventService } from './algorithms/structure-event.service';
import { SwingStructureService } from './algorithms/swing-structure.service';
import { LiquidityStructureService } from './liquidity-structure.service';

describe('LiquidityStructureService', () => {
  const technical = new TechnicalIntelligenceService(
    new PriceTrendService(),
    new MomentumService(),
    new VolatilityService(),
    new VolumeService(),
    new SupportResistanceService(),
    new MarketStructureService(new FibonacciSwingService()),
    new CandlestickService(),
    new ChartPatternService(),
  );
  const service = new LiquidityStructureService(
    technical,
    new SwingStructureService(new FibonacciSwingService()),
    new StructureEventService(),
    new LiquidityZoneService(),
    new BreakoutSweepService(),
  );
  const quality = new MarketDataQualityService();

  const snapshot = (count = 11): MarketSnapshot => ({
    instrument: {
      symbol: 'TEST',
      exchange: 'NSE',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    source: 'fixture',
    fetchedAt: '2026-10-11T12:00:00.000Z',
    candles: [
      [10, 8],
      [12, 9],
      [15, 11],
      [12, 9],
      [11, 7],
      [13, 10],
      [15.1, 12],
      [14, 10],
      [13, 8],
      [15, 11],
      [17, 13],
    ]
      .slice(0, count)
      .map(([high, low], index) => ({
        timestamp: `2026-10-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
        open: low + 1,
        high,
        low,
        close: low + (high - low) * 0.6,
        volume: 100 + index * 10,
      })),
  });

  const analyze = (marketSnapshot = snapshot(), asOf?: string) =>
    service.analyze({
      requestId: 'stage-14-test',
      snapshot: marketSnapshot,
      asOf,
      tickSize: 0.2,
      dataQuality: quality.validate(marketSnapshot),
      technicalIntelligence: technical.analyze(marketSnapshot),
    });

  it('confirms pivots only after the configured right-side candles and retains tail candidates as unconfirmed', () => {
    const result = analyze();

    expect(result.status).toBe('DEGRADED');
    expect(
      result.swingPoints.some(
        (swing) => swing.state === 'CONFIRMED' && swing.confirmedAt !== null,
      ),
    ).toBe(true);
    expect(
      result.swingPoints.some(
        (swing) => swing.state === 'UNCONFIRMED' && swing.confirmedAt === null,
      ),
    ).toBe(true);
    expect(
      result.swingPoints.every(
        (swing) =>
          swing.confirmedAt === null || swing.confirmedAt >= swing.pivotTime,
      ),
    ).toBe(true);
    expect(result.limitations).toContain(
      'Order-book, bid/ask, and open-interest data were not supplied; no order-book liquidity conclusion was made.',
    );
  });

  it('groups equal highs as a potential liquidity area without claiming resting orders', () => {
    const result = analyze();

    expect(result.potentialLiquidityAreas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'EQUAL_HIGHS',
          caveat: expect.stringContaining('not evidence of resting orders'),
        }),
      ]),
    );
  });

  it('keeps historical as-of output unchanged when later candles are present', () => {
    const full = snapshot();
    const cutoff = full.candles[8].timestamp;
    const withFuture = analyze(full, cutoff);
    const truncated = snapshot(9);
    const replay = analyze(truncated, cutoff);

    const { analyzedAt: withFutureAnalyzedAt, ...withFutureComparable } =
      withFuture;
    const { analyzedAt: replayAnalyzedAt, ...replayComparable } = replay;
    expect(withFutureAnalyzedAt).toBeDefined();
    expect(replayAnalyzedAt).toBeDefined();
    expect(withFutureComparable).toEqual(replayComparable);
  });

  it('fails closed for invalid upstream data rather than emitting an empty successful analysis', () => {
    const invalid = snapshot();
    invalid.candles[3] = { ...invalid.candles[3], high: 1, low: 10 };
    const result = service.analyze({
      requestId: 'invalid',
      snapshot: invalid,
      dataQuality: quality.validate(invalid),
      technicalIntelligence: technical.analyze(snapshot()),
    });

    expect(result).toMatchObject({ status: 'FAILED', swingPoints: [] });
    expect(result.limitations[0]).toContain('Upstream data quality is invalid');
  });

  it('distinguishes wick-return sweep candidates from close-confirmed breakouts', () => {
    const twoCandles = snapshot(2);
    twoCandles.candles[0] = {
      ...twoCandles.candles[0],
      open: 99,
      high: 100,
      low: 98,
      close: 99,
    };
    twoCandles.candles[1] = {
      ...twoCandles.candles[1],
      open: 99,
      high: 102,
      low: 98,
      close: 99.5,
    };
    const level = {
      type: 'RESISTANCE' as const,
      price: 100,
      strength: 50,
      touches: 2,
      source: 'SWING' as const,
      distanceFromPricePercentage: 0,
      broken: false,
    };
    const engine = new BreakoutSweepService();
    const sweep = engine.analyze(twoCandles, [level], 0.1, null);
    twoCandles.candles[1] = { ...twoCandles.candles[1], close: 101 };
    const breakout = engine.analyze(twoCandles, [level], 0.1, 1.2);

    expect(sweep.sweeps).toEqual([
      expect.objectContaining({
        direction: 'BEARISH',
        rule: 'CROSS_AND_CLOSE_BACK',
      }),
    ]);
    expect(sweep.breakouts).toHaveLength(0);
    expect(breakout.breakouts).toEqual([
      expect.objectContaining({
        direction: 'BULLISH',
        confirmed: true,
        volumeConfirmation: 'CONFIRMED',
      }),
    ]);
    expect(breakout.sweeps).toHaveLength(0);
  });
});
