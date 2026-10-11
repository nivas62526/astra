import { Injectable } from '@nestjs/common';
import { FibonacciSwingPair } from '../swing/fibonacci-swing.types';
import {
  FibonacciRetracementLevel,
  FibonacciRetracementResult,
} from './fibonacci-retracement.types';

export interface FibonacciRetracementOptions {
  ratios?: number[];
  goldenZoneLowerRatio?: number;
  goldenZoneUpperRatio?: number;
}

const DEFAULT_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

@Injectable()
export class FibonacciRetracementService {
  calculate(
    pair: FibonacciSwingPair,
    currentPrice: number | null = null,
    options: FibonacciRetracementOptions = {},
  ): FibonacciRetracementResult {
    const ratios = [...(options.ratios ?? DEFAULT_RATIOS)];

    const lower = options.goldenZoneLowerRatio ?? 0.382;
    const upper = options.goldenZoneUpperRatio ?? 0.618;

    this.validate(pair, ratios, lower, upper);

    const range = pair.high.price - pair.low.price;

    const levels = ratios
      .sort((a, b) => a - b)
      .map((ratio) =>
        this.level(
          ratio,
          this.price(pair, ratio),
          currentPrice,
          range,
        ),
      );

    const z1 = this.price(pair, lower);
    const z2 = this.price(pair, upper);

    const goldenZone = {
      lowerRatio: lower,
      upperRatio: upper,
      lowerPrice: this.round(Math.min(z1, z2)),
      upperPrice: this.round(Math.max(z1, z2)),
      centerPrice: this.round((z1 + z2) / 2),
    };

    const nearestLevel =
      currentPrice === null
        ? null
        : [...levels].sort(
            (a, b) =>
              Math.abs(a.price - currentPrice) -
              Math.abs(b.price - currentPrice),
          )[0] ?? null;

    return {
      direction: pair.direction,
      swingLow: pair.low.price,
      swingHigh: pair.high.price,
      currentPrice,
      levels,
      goldenZone,
      nearestLevel,
      confidence: this.confidence(
        pair,
        levels.length,
        currentPrice,
      ),
    };
  }

  private level(
    ratio: number,
    price: number,
    currentPrice: number | null,
    range: number,
  ): FibonacciRetracementLevel {
    const distance =
      currentPrice === null || currentPrice === 0
        ? 0
        : Math.abs(
            ((price - currentPrice) / currentPrice) * 100,
          );

    const tolerance = range * 0.001;

    const touched =
      currentPrice !== null &&
      Math.abs(currentPrice - price) <= tolerance;

    const crossed =
      currentPrice !== null &&
      (currentPrice > price || touched);

    const broken =
      currentPrice !== null &&
      currentPrice < price;

    const importance =
      ratio === 0.5 || ratio === 0.618
        ? 20
        : ratio === 0.382 || ratio === 0.786
          ? 10
          : 0;

    const relevance = Math.min(
      100,
      this.round(
        35 +
          importance +
          Math.max(0, 20 - distance) +
          (touched ? 25 : 0),
      ),
    );

    return {
      ratio,
      label: `${this.round(ratio * 100)}%`,
      price: this.round(price),
      distanceFromPricePercentage: this.round(distance),
      touched,
      crossed,
      broken,
      relevance,
    };
  }

  private price(
    pair: FibonacciSwingPair,
    ratio: number,
  ): number {
    const range = pair.high.price - pair.low.price;

    if (pair.direction === 'BULLISH') {
      return pair.high.price - range * ratio;
    }

    return pair.low.price + range * ratio;
  }

  private confidence(
    pair: FibonacciSwingPair,
    count: number,
    current: number | null,
  ): number {
    let confidence =
      40 + Math.min(30, pair.strength * 0.3);

    if (count >= 5) {
      confidence += 15;
    }

    if (current !== null) {
      confidence += 15;
    }

    return Math.min(100, Math.round(confidence));
  }

  private validate(
    pair: FibonacciSwingPair,
    ratios: number[],
    lower: number,
    upper: number,
  ): void {
    if (!pair?.low || !pair.high) {
      throw new Error(
        'A valid Fibonacci swing pair is required',
      );
    }

    if (
      pair.low.price <= 0 ||
      pair.high.price <= 0
    ) {
      throw new Error(
        'Fibonacci anchor prices must be greater than zero',
      );
    }

    if (pair.low.price === pair.high.price) {
      throw new Error(
        'Fibonacci anchor prices must not be equal',
      );
    }

    if (
      !ratios.length ||
      ratios.some(
        (ratio) =>
          !Number.isFinite(ratio) || ratio < 0,
      )
    ) {
      throw new Error(
        'Fibonacci ratios must be finite non-negative numbers',
      );
    }

    if (
      !Number.isFinite(lower) ||
      !Number.isFinite(upper) ||
      lower < 0 ||
      upper < 0 ||
      lower >= upper
    ) {
      throw new Error(
        'Golden zone ratios must be ordered and non-negative',
      );
    }
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}
