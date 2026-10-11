import { Injectable } from '@nestjs/common';
import {
  MarketCandle,
  MarketSnapshot,
} from '../../domain/market.types';
import {
  ChartPattern,
  ChartPatternDetection,
  ChartPatternDirection,
  ChartPatternIntelligenceResult,
  ChartPatternStrength,
} from './chart-pattern.types';

interface Pivot {
  index: number;
  price: number;
  type: 'HIGH' | 'LOW';
}

@Injectable()
export class ChartPatternService {
  analyze(snapshot: MarketSnapshot): ChartPatternIntelligenceResult {
    const candles = snapshot.candles ?? [];

    if (candles.length < 5) {
      return this.empty(snapshot, 'INSUFFICIENT_DATA');
    }

    if (candles.some((c) => !this.isValidCandle(c))) {
      return this.empty(snapshot, 'INVALID_DATA');
    }

    const patterns = this.detect(candles);
    const strongestPattern = this.selectStrongest(patterns);

    return {
      interval: snapshot.interval,
      timestamp: candles[candles.length - 1].timestamp,
      patterns,
      strongestPattern,
      direction: strongestPattern?.direction ?? 'NEUTRAL',
      strength: strongestPattern?.strength ?? 'WEAK',
      confidence: strongestPattern?.confidence ?? 0,
      candleCount: candles.length,
      status: 'ANALYZED',
    };
  }

  private detect(candles: MarketCandle[]): ChartPatternDetection[] {
    const pivots = this.getPivots(candles);
    const detections: ChartPatternDetection[] = [];

    const doubleTop = this.detectDoubleTop(candles, pivots);
    if (doubleTop) detections.push(doubleTop);

    const doubleBottom = this.detectDoubleBottom(candles, pivots);
    if (doubleBottom) detections.push(doubleBottom);

    const headShoulders = this.detectHeadAndShoulders(candles, pivots);
    if (headShoulders) detections.push(headShoulders);

    const inverse = this.detectInverseHeadAndShoulders(candles, pivots);
    if (inverse) detections.push(inverse);

    const ascending = this.detectAscendingTriangle(candles, pivots);
    if (ascending) detections.push(ascending);

    const descending = this.detectDescendingTriangle(candles, pivots);
    if (descending) detections.push(descending);

    const symmetrical = this.detectSymmetricalTriangle(candles, pivots);
    if (symmetrical) detections.push(symmetrical);

    return detections;
  }

  private detectDoubleTop(
    candles: MarketCandle[],
    pivots: Pivot[],
  ): ChartPatternDetection | null {
    const highs = pivots.filter((p) => p.type === 'HIGH');

    if (highs.length < 2) return null;

    const a = highs[highs.length - 2];
    const b = highs[highs.length - 1];

    const tolerance = this.percent(a.price, 2);

    if (Math.abs(a.price - b.price) > tolerance) return null;

    const between = candles
      .slice(a.index, b.index + 1)
      .map((c) => c.low);

    const valley = Math.min(...between);

    if (valley >= Math.min(a.price, b.price)) return null;

    const confirmed =
      candles[candles.length - 1].close < valley;

    return this.create(
      'DOUBLE_TOP',
      'BEARISH',
      confirmed ? 'CONFIRMED' : 'FORMING',
      candles[b.index].timestamp,
      confirmed ? 88 : 76,
      [
        'Two swing highs formed at approximately the same price',
        `Peak difference: ${this.round(Math.abs(a.price - b.price))}`,
        `Valley support: ${this.round(valley)}`,
        confirmed
          ? 'Price closed below the valley support'
          : 'Neckline breakdown is not yet confirmed',
      ],
      null,
      Math.max(a.price, b.price),
      valley,
    );
  }

  private detectDoubleBottom(
    candles: MarketCandle[],
    pivots: Pivot[],
  ): ChartPatternDetection | null {
    const lows = pivots.filter((p) => p.type === 'LOW');

    if (lows.length < 2) return null;

    const a = lows[lows.length - 2];
    const b = lows[lows.length - 1];

    const tolerance = this.percent(a.price, 2);

    if (Math.abs(a.price - b.price) > tolerance) return null;

    const between = candles
      .slice(a.index, b.index + 1)
      .map((c) => c.high);

    const peak = Math.max(...between);

    if (peak <= Math.max(a.price, b.price)) return null;

    const confirmed =
      candles[candles.length - 1].close > peak;

    return this.create(
      'DOUBLE_BOTTOM',
      'BULLISH',
      confirmed ? 'CONFIRMED' : 'FORMING',
      candles[b.index].timestamp,
      confirmed ? 88 : 76,
      [
        'Two swing lows formed at approximately the same price',
        `Low difference: ${this.round(Math.abs(a.price - b.price))}`,
        `Neckline resistance: ${this.round(peak)}`,
        confirmed
          ? 'Price closed above the neckline'
          : 'Neckline breakout is not yet confirmed',
      ],
      peak,
      null,
      peak,
    );
  }

  private detectHeadAndShoulders(
    candles: MarketCandle[],
    pivots: Pivot[],
  ): ChartPatternDetection | null {
    const highs = pivots.filter((p) => p.type === 'HIGH');

    if (highs.length < 3) return null;

    const left = highs[highs.length - 3];
    const head = highs[highs.length - 2];
    const right = highs[highs.length - 1];

    const shoulderTolerance = this.percent(
      (left.price + right.price) / 2,
      8,
    );

    if (
      head.price <= left.price ||
      head.price <= right.price ||
      Math.abs(left.price - right.price) > shoulderTolerance
    ) {
      return null;
    }

    const lows = pivots.filter(
      (p) =>
        p.type === 'LOW' &&
        p.index > left.index &&
        p.index < right.index,
    );

    if (lows.length < 2) return null;

    const neckline =
      (lows[lows.length - 2].price + lows[lows.length - 1].price) / 2;

    const confirmed =
      candles[candles.length - 1].close < neckline;

    return this.create(
      'HEAD_AND_SHOULDERS',
      'BEARISH',
      confirmed ? 'CONFIRMED' : 'FORMING',
      candles[right.index].timestamp,
      confirmed ? 92 : 82,
      [
        'Three swing highs form left shoulder, head and right shoulder',
        'Head is higher than both shoulders',
        `Neckline: ${this.round(neckline)}`,
        confirmed
          ? 'Price closed below the neckline'
          : 'Neckline breakdown is not yet confirmed',
      ],
      null,
      head.price,
      neckline,
    );
  }

  private detectInverseHeadAndShoulders(
    candles: MarketCandle[],
    pivots: Pivot[],
  ): ChartPatternDetection | null {
    const lows = pivots.filter((p) => p.type === 'LOW');

    if (lows.length < 3) return null;

    const left = lows[lows.length - 3];
    const head = lows[lows.length - 2];
    const right = lows[lows.length - 1];

    const tolerance = this.percent(
      (left.price + right.price) / 2,
      8,
    );

    if (
      head.price >= left.price ||
      head.price >= right.price ||
      Math.abs(left.price - right.price) > tolerance
    ) {
      return null;
    }

    const highs = pivots.filter(
      (p) =>
        p.type === 'HIGH' &&
        p.index > left.index &&
        p.index < right.index,
    );

    if (highs.length < 2) return null;

    const neckline =
      (highs[highs.length - 2].price +
        highs[highs.length - 1].price) /
      2;

    const confirmed =
      candles[candles.length - 1].close > neckline;

    return this.create(
      'INVERSE_HEAD_AND_SHOULDERS',
      'BULLISH',
      confirmed ? 'CONFIRMED' : 'FORMING',
      candles[right.index].timestamp,
      confirmed ? 92 : 82,
      [
        'Three swing lows form left shoulder, head and right shoulder',
        'Head is lower than both shoulders',
        `Neckline: ${this.round(neckline)}`,
        confirmed
          ? 'Price closed above the neckline'
          : 'Neckline breakout is not yet confirmed',
      ],
      neckline,
      null,
      neckline,
    );
  }

  private detectAscendingTriangle(
    candles: MarketCandle[],
    pivots: Pivot[],
  ): ChartPatternDetection | null {
    const highs = pivots.filter((p) => p.type === 'HIGH');
    const lows = pivots.filter((p) => p.type === 'LOW');

    if (highs.length < 2 || lows.length < 2) return null;

    const h1 = highs[highs.length - 2];
    const h2 = highs[highs.length - 1];
    const l1 = lows[lows.length - 2];
    const l2 = lows[lows.length - 1];

    const resistanceTolerance = this.percent(
      (h1.price + h2.price) / 2,
      2,
    );

    if (
      Math.abs(h1.price - h2.price) > resistanceTolerance ||
      l2.price <= l1.price
    ) {
      return null;
    }

    const breakout = candles[candles.length - 1].close > Math.max(h1.price, h2.price);

    return this.create(
      'ASCENDING_TRIANGLE',
      'BULLISH',
      breakout ? 'CONFIRMED' : 'FORMING',
      candles[l2.index].timestamp,
      breakout ? 87 : 75,
      [
        'Swing highs form a relatively horizontal resistance',
        'Successive swing lows are rising',
        `Resistance: ${this.round((h1.price + h2.price) / 2)}`,
        `Latest swing low: ${this.round(l2.price)}`,
      ],
      (h1.price + h2.price) / 2,
      null,
      null,
    );
  }

  private detectDescendingTriangle(
    candles: MarketCandle[],
    pivots: Pivot[],
  ): ChartPatternDetection | null {
    const highs = pivots.filter((p) => p.type === 'HIGH');
    const lows = pivots.filter((p) => p.type === 'LOW');

    if (highs.length < 2 || lows.length < 2) return null;

    const h1 = highs[highs.length - 2];
    const h2 = highs[highs.length - 1];
    const l1 = lows[lows.length - 2];
    const l2 = lows[lows.length - 1];

    const supportTolerance = this.percent(
      (l1.price + l2.price) / 2,
      2,
    );

    if (
      Math.abs(l1.price - l2.price) > supportTolerance ||
      h2.price >= h1.price
    ) {
      return null;
    }

    const breakdown =
      candles[candles.length - 1].close <
      Math.min(l1.price, l2.price);

    return this.create(
      'DESCENDING_TRIANGLE',
      'BEARISH',
      breakdown ? 'CONFIRMED' : 'FORMING',
      candles[h2.index].timestamp,
      breakdown ? 87 : 75,
      [
        'Swing lows form relatively horizontal support',
        'Successive swing highs are falling',
        `Support: ${this.round((l1.price + l2.price) / 2)}`,
        `Latest swing high: ${this.round(h2.price)}`,
      ],
      null,
      (l1.price + l2.price) / 2,
      null,
    );
  }

  private detectSymmetricalTriangle(
    candles: MarketCandle[],
    pivots: Pivot[],
  ): ChartPatternDetection | null {
    const highs = pivots.filter((p) => p.type === 'HIGH');
    const lows = pivots.filter((p) => p.type === 'LOW');

    if (highs.length < 2 || lows.length < 2) return null;

    const h1 = highs[highs.length - 2];
    const h2 = highs[highs.length - 1];
    const l1 = lows[lows.length - 2];
    const l2 = lows[lows.length - 1];

    if (
      h2.price >= h1.price ||
      l2.price <= l1.price
    ) {
      return null;
    }

    const upperSlope = h2.price - h1.price;
    const lowerSlope = l2.price - l1.price;

    const contraction =
      Math.abs(upperSlope) > 0 &&
      Math.abs(lowerSlope) > 0;

    if (!contraction) return null;

    const latest = candles[candles.length - 1];

    return this.create(
      'SYMMETRICAL_TRIANGLE',
      'NEUTRAL',
      'FORMING',
      latest.timestamp,
      72,
      [
        'Successive swing highs are declining',
        'Successive swing lows are rising',
        'Price structure is contracting toward an apex',
        'Breakout direction is not assumed before confirmation',
      ],
      null,
      null,
      null,
    );
  }

  private create(
    pattern: ChartPattern,
    direction: ChartPatternDirection,
    status: 'FORMING' | 'CONFIRMED',
    timestamp: string,
    confidence: number,
    evidence: string[],
    resistance: number | null,
    support: number | null,
    neckline: number | null,
  ): ChartPatternDetection {
    return {
      pattern,
      direction,
      status,
      strength: this.strength(confidence),
      confidence: this.round(this.clamp(confidence)),
      timestamp,
      evidence,
      keyLevels: {
        support: support === null ? null : this.round(support),
        resistance:
          resistance === null ? null : this.round(resistance),
        neckline:
          neckline === null ? null : this.round(neckline),
      },
    };
  }

  private getPivots(candles: MarketCandle[]): Pivot[] {
    const pivots: Pivot[] = [];

    for (let i = 1; i < candles.length - 1; i++) {
      const previous = candles[i - 1];
      const current = candles[i];
      const next = candles[i + 1];

      if (
        current.high >= previous.high &&
        current.high >= next.high &&
        (current.high > previous.high ||
          current.high > next.high)
      ) {
        pivots.push({
          index: i,
          price: current.high,
          type: 'HIGH',
        });
      }

      if (
        current.low <= previous.low &&
        current.low <= next.low &&
        (current.low < previous.low ||
          current.low < next.low)
      ) {
        pivots.push({
          index: i,
          price: current.low,
          type: 'LOW',
        });
      }
    }

    return pivots.sort((a, b) => a.index - b.index);
  }

  private selectStrongest(
    patterns: ChartPatternDetection[],
  ): ChartPatternDetection | null {
    if (!patterns.length) return null;

    const priority: Record<ChartPattern, number> = {
      HEAD_AND_SHOULDERS: 7,
      INVERSE_HEAD_AND_SHOULDERS: 7,
      DOUBLE_TOP: 6,
      DOUBLE_BOTTOM: 6,
      ASCENDING_TRIANGLE: 5,
      DESCENDING_TRIANGLE: 5,
      SYMMETRICAL_TRIANGLE: 4,
    };

    return patterns.reduce((best, candidate) => {
      const p1 = priority[best.pattern];
      const p2 = priority[candidate.pattern];

      if (p2 !== p1) {
        return p2 > p1 ? candidate : best;
      }

      return candidate.confidence > best.confidence
        ? candidate
        : best;
    });
  }

  private isValidCandle(candle: MarketCandle): boolean {
    const values = [
      candle.open,
      candle.high,
      candle.low,
      candle.close,
      candle.volume,
    ];

    if (values.some((v) => !Number.isFinite(v))) return false;
    if (candle.high < candle.low) return false;
    if (candle.high < Math.max(candle.open, candle.close)) return false;
    if (candle.low > Math.min(candle.open, candle.close)) return false;

    return true;
  }

  private empty(
    snapshot: MarketSnapshot,
    status: 'INSUFFICIENT_DATA' | 'INVALID_DATA',
  ): ChartPatternIntelligenceResult {
    return {
      interval: snapshot.interval,
      timestamp: null,
      patterns: [],
      strongestPattern: null,
      direction: 'NEUTRAL',
      strength: 'WEAK',
      confidence: 0,
      candleCount: snapshot.candles?.length ?? 0,
      status,
    };
  }

  private percent(value: number, percentage: number): number {
    return Math.abs(value) * (percentage / 100);
  }

  private strength(confidence: number): ChartPatternStrength {
    if (confidence >= 85) return 'STRONG';
    if (confidence >= 70) return 'MODERATE';
    return 'WEAK';
  }

  private clamp(value: number): number {
    return Math.min(100, Math.max(0, value));
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}
