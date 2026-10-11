import { Injectable } from '@nestjs/common';

import {
  MarketSnapshot,
} from '../../domain/market.types';

import {
  FibonacciSwingPoint,
} from '../fibonacci/swing/fibonacci-swing.types';

import {
  FibonacciSwingService,
} from '../fibonacci/swing/fibonacci-swing.service';

import {
  MarketStructureBias,
  MarketStructureEvent,
  MarketStructurePoint,
  MarketStructureResult,
} from './market-structure.types';

@Injectable()
export class MarketStructureService {
  constructor(
    private readonly fibonacciSwingService: FibonacciSwingService,
  ) {}

  analyze(
    snapshot: MarketSnapshot,
  ): MarketStructureResult {
    const candles = snapshot.candles ?? [];

    if (candles.length === 0) {
      return {
        interval: snapshot.interval,
        timestamp: null,
        status: 'INSUFFICIENT_DATA',
        bias: 'RANGE',
        swingPoints: [],
        higherHighs: [],
        higherLows: [],
        lowerHighs: [],
        lowerLows: [],
        latestEvent: null,
        events: [],
        confidence: 0,
        evidence: [
          'No candles were supplied.',
        ],
      };
    }

    if (!this.validateCandles(candles)) {
      return {
        interval: snapshot.interval,
        timestamp: candles[candles.length - 1]?.timestamp ?? null,
        status: 'INVALID_DATA',
        bias: 'RANGE',
        swingPoints: [],
        higherHighs: [],
        higherLows: [],
        lowerHighs: [],
        lowerLows: [],
        latestEvent: null,
        events: [],
        confidence: 0,
        evidence: [
          'Market snapshot contains invalid OHLCV values.',
        ],
      };
    }

    const fibonacciAnalysis =
      this.fibonacciSwingService.analyze(
        snapshot,
        {
          leftBars: 2,
          rightBars: 2,
          minStrength: 40,
          maxPointsPerSide: 20,
        },
      );

    const allSwings = [
      ...fibonacciAnalysis.swingHighs,
      ...fibonacciAnalysis.swingLows,
    ].sort(
      (a, b) =>
        a.index - b.index ||
        a.price - b.price,
    );

    if (allSwings.length < 2) {
      return {
        interval: snapshot.interval,
        timestamp: candles[candles.length - 1].timestamp,
        status: 'INSUFFICIENT_DATA',
        bias: 'RANGE',
        swingPoints: [],
        higherHighs: [],
        higherLows: [],
        lowerHighs: [],
        lowerLows: [],
        latestEvent: null,
        events: [],
        confidence: Math.min(
          100,
          Math.max(
            0,
            Math.round(
              fibonacciAnalysis.confidence * 0.5,
            ),
          ),
        ),
        evidence: [
          'Existing Fibonacci Swing Engine did not provide enough confirmed swings for market-structure classification.',
        ],
      };
    }

    const swingPoints =
      this.classifySwings(allSwings);

    const higherHighs =
      swingPoints.filter(
        (point) => point.label === 'HH',
      );

    const higherLows =
      swingPoints.filter(
        (point) => point.label === 'HL',
      );

    const lowerHighs =
      swingPoints.filter(
        (point) => point.label === 'LH',
      );

    const lowerLows =
      swingPoints.filter(
        (point) => point.label === 'LL',
      );

    const bias =
      this.resolveBias(
        higherHighs,
        higherLows,
        lowerHighs,
        lowerLows,
      );

    const events =
      this.detectStructureEvents(
        candles,
        bias,
        higherHighs,
        higherLows,
        lowerHighs,
        lowerLows,
      );

    const confidence =
      this.calculateConfidence(
        fibonacciAnalysis.confidence,
        swingPoints.length,
        bias,
        events.length,
      );

    const evidence: string[] = [
      'Market structure is derived from the existing Fibonacci Swing Engine.',
      `Confirmed swing points analyzed: ${allSwings.length}.`,
      `Classified structure points: ${swingPoints.length}.`,
      `Resolved market structure bias: ${bias}.`,
    ];

    if (events.length > 0) {
      evidence.push(
        `Detected ${events.length} structural event(s): ${events.map((event) => event.type).join(', ')}.`,
      );
    } else {
      evidence.push(
        'No confirmed BOS or CHoCH crossing was detected on the latest candle transition.',
      );
    }

    return {
      interval: snapshot.interval,
      timestamp: candles[candles.length - 1].timestamp,
      status: 'ANALYZED',
      bias,
      swingPoints,
      higherHighs,
      higherLows,
      lowerHighs,
      lowerLows,
      latestEvent:
        events.length > 0
          ? events[events.length - 1]
          : null,
      events,
      confidence,
      evidence,
    };
  }

  private classifySwings(
    swings: FibonacciSwingPoint[],
  ): MarketStructurePoint[] {
    const previousByType =
      new Map<
        FibonacciSwingPoint['type'],
        FibonacciSwingPoint
      >();

    const classified: MarketStructurePoint[] = [];

    for (const swing of swings) {
      const previous =
        previousByType.get(swing.type);

      if (!previous) {
        previousByType.set(
          swing.type,
          swing,
        );
        continue;
      }

      // Equal-price swings do not establish
      // HH/LH or HL/LL structure.
      if (swing.price === previous.price) {
        previousByType.set(
          swing.type,
          swing,
        );
        continue;
      }

      if (swing.type === 'SWING_HIGH') {
        classified.push({
          swing,
          label:
            swing.price > previous.price
              ? 'HH'
              : 'LH',
        });
      } else {
        classified.push({
          swing,
          label:
            swing.price > previous.price
              ? 'HL'
              : 'LL',
        });
      }

      previousByType.set(
        swing.type,
        swing,
      );
    }

    return classified;
  }

  private resolveBias(
    higherHighs: MarketStructurePoint[],
    higherLows: MarketStructurePoint[],
    lowerHighs: MarketStructurePoint[],
    lowerLows: MarketStructurePoint[],
  ): MarketStructureBias {
    const latestHigh =
      this.latest([
        ...higherHighs,
        ...lowerHighs,
      ]);

    const latestLow =
      this.latest([
        ...higherLows,
        ...lowerLows,
      ]);

    if (!latestHigh || !latestLow) {
      return 'RANGE';
    }

    if (
      latestHigh.label === 'HH' &&
      latestLow.label === 'HL'
    ) {
      return 'BULLISH';
    }

    if (
      latestHigh.label === 'LH' &&
      latestLow.label === 'LL'
    ) {
      return 'BEARISH';
    }

    return 'TRANSITION';
  }

  private detectStructureEvents(
    candles: MarketSnapshot['candles'],
    bias: MarketStructureBias,
    higherHighs: MarketStructurePoint[],
    higherLows: MarketStructurePoint[],
    lowerHighs: MarketStructurePoint[],
    lowerLows: MarketStructurePoint[],
  ): MarketStructureEvent[] {
    if (candles.length < 2) {
      return [];
    }

    const previousClose =
      candles[candles.length - 2].close;

    const currentCandle =
      candles[candles.length - 1];

    const currentClose =
      currentCandle.close;

    const events: MarketStructureEvent[] = [];

    if (bias === 'BULLISH') {
      const latestHH =
        this.latest(higherHighs);

      const latestHL =
        this.latest(higherLows);

      if (
        latestHH &&
        previousClose <= latestHH.swing.price &&
        currentClose > latestHH.swing.price
      ) {
        events.push({
          type: 'BOS',
          direction: 'BULLISH',
          price: currentClose,
          timestamp: currentCandle.timestamp,
          referenceSwing: latestHH,
          evidence: [
            'Bullish structure is established by HH and HL.',
            `Price crossed above the latest higher high at ${latestHH.swing.price}.`,
          ],
        });
      }

      if (
        latestHL &&
        previousClose >= latestHL.swing.price &&
        currentClose < latestHL.swing.price
      ) {
        events.push({
          type: 'CHoCH',
          direction: 'BEARISH',
          price: currentClose,
          timestamp: currentCandle.timestamp,
          referenceSwing: latestHL,
          evidence: [
            'Bullish structure was established by HH and HL.',
            `Price crossed below the latest higher low at ${latestHL.swing.price}.`,
          ],
        });
      }
    }

    if (bias === 'BEARISH') {
      const latestLH =
        this.latest(lowerHighs);

      const latestLL =
        this.latest(lowerLows);

      if (
        latestLL &&
        previousClose >= latestLL.swing.price &&
        currentClose < latestLL.swing.price
      ) {
        events.push({
          type: 'BOS',
          direction: 'BEARISH',
          price: currentClose,
          timestamp: currentCandle.timestamp,
          referenceSwing: latestLL,
          evidence: [
            'Bearish structure is established by LH and LL.',
            `Price crossed below the latest lower low at ${latestLL.swing.price}.`,
          ],
        });
      }

      if (
        latestLH &&
        previousClose <= latestLH.swing.price &&
        currentClose > latestLH.swing.price
      ) {
        events.push({
          type: 'CHoCH',
          direction: 'BULLISH',
          price: currentClose,
          timestamp: currentCandle.timestamp,
          referenceSwing: latestLH,
          evidence: [
            'Bearish structure was established by LH and LL.',
            `Price crossed above the latest lower high at ${latestLH.swing.price}.`,
          ],
        });
      }
    }

    return events;
  }

  private calculateConfidence(
    fibonacciConfidence: number,
    structurePointCount: number,
    bias: MarketStructureBias,
    eventCount: number,
  ): number {
    let confidence =
      fibonacciConfidence * 0.5;

    confidence += Math.min(
      25,
      structurePointCount * 5,
    );

    if (
      bias === 'BULLISH' ||
      bias === 'BEARISH'
    ) {
      confidence += 15;
    } else if (
      bias === 'TRANSITION'
    ) {
      confidence += 8;
    }

    confidence += Math.min(
      10,
      eventCount * 10,
    );

    return Math.min(
      100,
      Math.max(
        0,
        Math.round(confidence * 100) / 100,
      ),
    );
  }

  private latest(
    points: MarketStructurePoint[],
  ): MarketStructurePoint | null {
    if (points.length === 0) {
      return null;
    }

    return points.reduce(
      (latest, current) =>
        current.swing.index > latest.swing.index
          ? current
          : latest,
    );
  }

  private validateCandles(
    candles: MarketSnapshot['candles'],
  ): boolean {
    return candles.every(
      (candle) =>
        Number.isFinite(candle.open) &&
        Number.isFinite(candle.high) &&
        Number.isFinite(candle.low) &&
        Number.isFinite(candle.close) &&
        Number.isFinite(candle.volume) &&
        candle.high >= candle.low &&
        candle.high >= candle.open &&
        candle.high >= candle.close &&
        candle.low <= candle.open &&
        candle.low <= candle.close &&
        candle.volume >= 0,
    );
  }
}
