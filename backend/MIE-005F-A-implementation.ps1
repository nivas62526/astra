
$ErrorActionPreference = "Stop"

$root = "src\market-intelligence\technical\fibonacci\swing"
New-Item -ItemType Directory -Force -Path $root | Out-Null

@'
import {
  MarketSnapshot,
} from '../../../domain/market.types';

export type FibonacciSwingType =
  | 'SWING_HIGH'
  | 'SWING_LOW';

export interface FibonacciSwingPoint {
  index: number;
  timestamp: string;
  price: number;
  type: FibonacciSwingType;
  strength: number;
  leftBars: number;
  rightBars: number;
  confirmed: boolean;
}

export interface FibonacciSwingPair {
  low: FibonacciSwingPoint;
  high: FibonacciSwingPoint;
  direction: 'BULLISH' | 'BEARISH';
  range: number;
  rangePercentage: number;
  strength: number;
}

export interface FibonacciSwingAnalysis {
  swingHighs: FibonacciSwingPoint[];
  swingLows: FibonacciSwingPoint[];
  primaryPair: FibonacciSwingPair | null;
  currentPrice: number | null;
  confidence: number;
}
'@ | Set-Content "$root\fibonacci-swing.types.ts" -Encoding UTF8

@'
import { Injectable } from '@nestjs/common';

import { MarketSnapshot } from '../../../domain/market.types';

import {
  FibonacciSwingAnalysis,
  FibonacciSwingPair,
  FibonacciSwingPoint,
} from './fibonacci-swing.types';

export interface FibonacciSwingOptions {
  leftBars?: number;
  rightBars?: number;
  minStrength?: number;
  maxPointsPerSide?: number;
}

@Injectable()
export class FibonacciSwingService {
  analyze(
    snapshot: MarketSnapshot,
    options: FibonacciSwingOptions = {},
  ): FibonacciSwingAnalysis {
    const leftBars = options.leftBars ?? 2;
    const rightBars = options.rightBars ?? 2;
    const minStrength = options.minStrength ?? 40;
    const maxPointsPerSide = options.maxPointsPerSide ?? 20;

    this.validateOptions(
      leftBars,
      rightBars,
      minStrength,
      maxPointsPerSide,
    );

    const candles = snapshot.candles;

    if (candles.length === 0) {
      return {
        swingHighs: [],
        swingLows: [],
        primaryPair: null,
        currentPrice: null,
        confidence: 0,
      };
    }

    if (
      candles.length <
      leftBars + rightBars + 1
    ) {
      return {
        swingHighs: [],
        swingLows: [],
        primaryPair: null,
        currentPrice: candles[candles.length - 1].close,
        confidence: 20,
      };
    }

    const swingHighs: FibonacciSwingPoint[] = [];
    const swingLows: FibonacciSwingPoint[] = [];

    for (
      let index = leftBars;
      index < candles.length - rightBars;
      index += 1
    ) {
      const highPoint =
        this.detectSwingHigh(
          candles,
          index,
          leftBars,
          rightBars,
        );

      const lowPoint =
        this.detectSwingLow(
          candles,
          index,
          leftBars,
          rightBars,
        );

      if (
        highPoint &&
        highPoint.strength >= minStrength
      ) {
        swingHighs.push(highPoint);
      }

      if (
        lowPoint &&
        lowPoint.strength >= minStrength
      ) {
        swingLows.push(lowPoint);
      }
    }

    const limitedHighs =
      this.limitPoints(
        swingHighs,
        maxPointsPerSide,
      );

    const limitedLows =
      this.limitPoints(
        swingLows,
        maxPointsPerSide,
      );

    const currentPrice =
      candles[candles.length - 1].close;

    const primaryPair =
      this.selectPrimaryPair(
        limitedHighs,
        limitedLows,
      );

    return {
      swingHighs: limitedHighs,
      swingLows: limitedLows,
      primaryPair,
      currentPrice,
      confidence:
        this.calculateConfidence(
          candles.length,
          limitedHighs.length,
          limitedLows.length,
          primaryPair,
        ),
    };
  }

  private detectSwingHigh(
    candles: MarketSnapshot['candles'],
    index: number,
    leftBars: number,
    rightBars: number,
  ): FibonacciSwingPoint | null {
    const candidate =
      candles[index].high;

    let leftCount = 0;
    let rightCount = 0;

    for (
      let offset = 1;
      offset <= leftBars;
      offset += 1
    ) {
      if (
        candidate >
        candles[index - offset].high
      ) {
        leftCount += 1;
      }
    }

    for (
      let offset = 1;
      offset <= rightBars;
      offset += 1
    ) {
      if (
        candidate >
        candles[index + offset].high
      ) {
        rightCount += 1;
      }
    }

    if (
      leftCount !== leftBars ||
      rightCount !== rightBars
    ) {
      return null;
    }

    const strength =
      this.calculateSwingStrength(
        candles,
        index,
        leftBars,
        rightBars,
        'SWING_HIGH',
      );

    return {
      index,
      timestamp: candles[index].timestamp,
      price: this.round(candidate),
      type: 'SWING_HIGH',
      strength,
      leftBars,
      rightBars,
      confirmed: true,
    };
  }

  private detectSwingLow(
    candles: MarketSnapshot['candles'],
    index: number,
    leftBars: number,
    rightBars: number,
  ): FibonacciSwingPoint | null {
    const candidate =
      candles[index].low;

    let leftCount = 0;
    let rightCount = 0;

    for (
      let offset = 1;
      offset <= leftBars;
      offset += 1
    ) {
      if (
        candidate <
        candles[index - offset].low
      ) {
        leftCount += 1;
      }
    }

    for (
      let offset = 1;
      offset <= rightBars;
      offset += 1
    ) {
      if (
        candidate <
        candles[index + offset].low
      ) {
        rightCount += 1;
      }
    }

    if (
      leftCount !== leftBars ||
      rightCount !== rightBars
    ) {
      return null;
    }

    const strength =
      this.calculateSwingStrength(
        candles,
        index,
        leftBars,
        rightBars,
        'SWING_LOW',
      );

    return {
      index,
      timestamp: candles[index].timestamp,
      price: this.round(candidate),
      type: 'SWING_LOW',
      strength,
      leftBars,
      rightBars,
      confirmed: true,
    };
  }

  private calculateSwingStrength(
    candles: MarketSnapshot['candles'],
    index: number,
    leftBars: number,
    rightBars: number,
    type: 'SWING_HIGH' | 'SWING_LOW',
  ): number {
    const candidate =
      type === 'SWING_HIGH'
        ? candles[index].high
        : candles[index].low;

    const neighbors = [
      ...Array.from(
        { length: leftBars },
        (_, offset) =>
          candles[index - offset - 1],
      ),
      ...Array.from(
        { length: rightBars },
        (_, offset) =>
          candles[index + offset + 1],
      ),
    ];

    if (neighbors.length === 0) {
      return 0;
    }

    let totalRelativeDistance = 0;

    for (const candle of neighbors) {
      const comparison =
        type === 'SWING_HIGH'
          ? candle.high
          : candle.low;

      if (candidate === 0) {
        continue;
      }

      totalRelativeDistance +=
        Math.abs(
          ((candidate - comparison) /
            candidate) *
            100,
        );
    }

    const averageDistance =
      totalRelativeDistance /
      neighbors.length;

    return Math.min(
      100,
      Math.max(
        0,
        this.round(
          averageDistance * 20,
        ),
      ),
    );
  }

  private selectPrimaryPair(
    swingHighs: FibonacciSwingPoint[],
    swingLows: FibonacciSwingPoint[],
  ): FibonacciSwingPair | null {
    if (
      swingHighs.length === 0 ||
      swingLows.length === 0
    ) {
      return null;
    }

    const candidates: FibonacciSwingPair[] = [];

    for (const low of swingLows) {
      for (const high of swingHighs) {
        if (low.index === high.index) {
          continue;
        }

        const range =
          Math.abs(
            high.price - low.price,
          );

        if (range <= 0) {
          continue;
        }

        const basePrice =
          Math.min(
            high.price,
            low.price,
          );

        const rangePercentage =
          basePrice === 0
            ? 0
            : (range / basePrice) * 100;

        candidates.push({
          low,
          high,
          direction:
            low.index < high.index
              ? 'BULLISH'
              : 'BEARISH',
          range: this.round(range),
          rangePercentage:
            this.round(
              rangePercentage,
            ),
          strength: this.round(
            (low.strength +
              high.strength) /
              2 +
              Math.min(
                30,
                rangePercentage,
              ),
          ),
        });
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    candidates.sort(
      (a, b) =>
        b.strength - a.strength ||
        b.rangePercentage -
          a.rangePercentage ||
        b.high.index -
          a.high.index,
    );

    return candidates[0];
  }

  private limitPoints(
    points: FibonacciSwingPoint[],
    maxPoints: number,
  ): FibonacciSwingPoint[] {
    return [...points]
      .sort(
        (a, b) =>
          b.strength - a.strength ||
          b.index - a.index,
      )
      .slice(0, maxPoints)
      .sort(
        (a, b) =>
          a.index - b.index,
      );
  }

  private calculateConfidence(
    candleCount: number,
    highCount: number,
    lowCount: number,
    primaryPair: FibonacciSwingPair | null,
  ): number {
    if (!primaryPair) {
      return candleCount < 10 ? 20 : 35;
    }

    let confidence = 45;

    if (candleCount >= 20) {
      confidence += 15;
    } else if (candleCount >= 10) {
      confidence += 10;
    }

    if (highCount > 0 && lowCount > 0) {
      confidence += 15;
    }

    confidence += Math.min(
      25,
      Math.round(
        primaryPair.strength * 0.25,
      ),
    );

    return Math.min(
      100,
      confidence,
    );
  }

  private validateOptions(
    leftBars: number,
    rightBars: number,
    minStrength: number,
    maxPointsPerSide: number,
  ): void {
    if (
      !Number.isInteger(leftBars) ||
      leftBars <= 0
    ) {
      throw new Error(
        'leftBars must be a positive integer',
      );
    }

    if (
      !Number.isInteger(rightBars) ||
      rightBars <= 0
    ) {
      throw new Error(
        'rightBars must be a positive integer',
      );
    }

    if (
      !Number.isFinite(minStrength) ||
      minStrength < 0 ||
      minStrength > 100
    ) {
      throw new Error(
        'minStrength must be between 0 and 100',
      );
    }

    if (
      !Number.isInteger(
        maxPointsPerSide,
      ) ||
      maxPointsPerSide <= 0
    ) {
      throw new Error(
        'maxPointsPerSide must be a positive integer',
      );
    }
  }

  private round(value: number): number {
    return Number(
      value.toFixed(8),
    );
  }
}
'@ | Set-Content "$root\fibonacci-swing.service.ts" -Encoding UTF8

@'
import { FibonacciSwingService } from './fibonacci-swing.service';

import { MarketSnapshot } from '../../../domain/market.types';

function createSnapshot(
  highs: number[],
  lows: number[],
  closes: number[] = highs.map(
    (high, index) =>
      (high + lows[index]) / 2,
  ),
): MarketSnapshot {
  return {
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'TEST',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    source: 'TEST',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    candles: closes.map(
      (close, index) => ({
        timestamp:
          `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
        open: close,
        high: highs[index],
        low: lows[index],
        close,
        volume: 1000,
      }),
    ),
  };
}

describe(
  'FibonacciSwingService',
  () => {
    let service: FibonacciSwingService;

    beforeEach(() => {
      service = new FibonacciSwingService();
    });

    it('detects confirmed swing highs and lows', () => {
      const result = service.analyze(
        createSnapshot(
          [101, 102, 110, 103, 104, 108, 105],
          [99, 98, 100, 97, 101, 99, 102],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(
        result.swingHighs.some(
          (point) => point.price === 110,
        ),
      ).toBe(true);

      expect(
        result.swingLows.some(
          (point) => point.price === 97,
        ),
      ).toBe(true);
    });

    it('selects a primary bullish swing pair', () => {
      const result = service.analyze(
        createSnapshot(
          [101, 102, 110, 103, 104, 108, 115, 111],
          [99, 98, 100, 97, 101, 99, 105, 107],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(result.primaryPair).not.toBeNull();
      expect(
        result.primaryPair!.direction,
      ).toBe('BULLISH');
      expect(
        result.primaryPair!.low.index,
      ).toBeLessThan(
        result.primaryPair!.high.index,
      );
    });

    it('returns insufficient confidence for short history', () => {
      const result = service.analyze(
        createSnapshot(
          [101, 102],
          [99, 98],
        ),
      );

      expect(result.primaryPair).toBeNull();
      expect(result.confidence).toBe(20);
    });

    it('returns no primary pair when one side is missing', () => {
      const result = service.analyze(
        createSnapshot(
          [100, 110, 105],
          [99, 100, 101],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(result.primaryPair).toBeNull();
    });

    it('rejects invalid options', () => {
      expect(() =>
        service.analyze(
          createSnapshot(
            [101, 110, 105],
            [99, 100, 101],
          ),
          { leftBars: 0 },
        ),
      ).toThrow(
        'leftBars must be a positive integer',
      );

      expect(() =>
        service.analyze(
          createSnapshot(
            [101, 110, 105],
            [99, 100, 101],
          ),
          { minStrength: 101 },
        ),
      ).toThrow(
        'minStrength must be between 0 and 100',
      );
    });

    it('is deterministic for identical input', () => {
      const snapshot = createSnapshot(
        [101, 102, 110, 103, 104, 108, 115, 111],
        [99, 98, 100, 97, 101, 99, 105, 107],
      );

      const first = service.analyze(
        snapshot,
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      const second = service.analyze(
        snapshot,
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(second).toEqual(first);
    });

    it('does not use an unconfirmed edge candle as a swing', () => {
      const result = service.analyze(
        createSnapshot(
          [120, 100, 101, 102],
          [118, 99, 100, 101],
        ),
        {
          leftBars: 1,
          rightBars: 1,
          minStrength: 0,
        },
      );

      expect(
        result.swingHighs.some(
          (point) => point.index === 0,
        ),
      ).toBe(false);
    });
  },
);
'@ | Set-Content "$root\fibonacci-swing.service.spec.ts" -Encoding UTF8

Write-Host ""
Write-Host "MIE-005F-A Fibonacci Swing & Anchor files created successfully." -ForegroundColor Green
Write-Host "Run:"
Write-Host "npx jest src/market-intelligence/technical/fibonacci/swing --runInBand"
Write-Host "npm run build"
