import { Injectable } from '@nestjs/common';
import {
  FibonacciProjectionLevel,
  FibonacciProjectionPoint,
  FibonacciProjectionResult,
  FibonacciProjectionTargetState,
} from './fibonacci-projection.types';

export interface FibonacciProjectionOptions {
  ratios?: number[];
}

const DEFAULT_PROJECTION_RATIOS = [
  1,
  1.272,
  1.618,
  2,
  2.618,
];

@Injectable()
export class FibonacciProjectionService {
  calculate(
    pointA: FibonacciProjectionPoint,
    pointB: FibonacciProjectionPoint,
    pointC: FibonacciProjectionPoint,
    direction: 'BULLISH' | 'BEARISH',
    currentPrice: number | null = null,
    options: FibonacciProjectionOptions = {},
  ): FibonacciProjectionResult {
    this.validatePoints(pointA, pointB, pointC);
    this.validateDirection(direction);

    const ratios = [
      ...(options.ratios ?? DEFAULT_PROJECTION_RATIOS),
    ];

    this.validateRatios(ratios);

    const abRange = Math.abs(pointB.price - pointA.price);

    const levels = ratios
      .sort((a, b) => a - b)
      .map((ratio) =>
        this.createLevel(
          pointC,
          direction,
          ratio,
          currentPrice,
          abRange,
        ),
      );

    const nearestTarget =
      currentPrice === null
        ? null
        : [...levels].sort(
            (a, b) =>
              Math.abs(a.price - currentPrice) -
              Math.abs(b.price - currentPrice),
          )[0] ?? null;

    const reachedTargets = levels.filter(
      (level) => level.reached,
    );

    return {
      direction,
      pointA,
      pointB,
      pointC,
      abRange: this.round(abRange),
      currentPrice,
      levels,
      nearestTarget,
      reachedTargets,
      confidence: this.calculateConfidence(
        pointA,
        pointB,
        pointC,
        levels.length,
        currentPrice,
      ),
    };
  }

  private createLevel(
    pointC: FibonacciProjectionPoint,
    direction: 'BULLISH' | 'BEARISH',
    ratio: number,
    currentPrice: number | null,
    abRange: number,
  ): FibonacciProjectionLevel {
    const price =
      direction === 'BULLISH'
        ? pointC.price + abRange * ratio
        : pointC.price - abRange * ratio;

    const distance =
      currentPrice === null || currentPrice === 0
        ? 0
        : Math.abs(
            ((price - currentPrice) / currentPrice) * 100,
          );

    const tolerance = Math.max(
      abRange * 0.001,
      price * 0.0001,
    );

    const touched =
      currentPrice !== null &&
      Math.abs(currentPrice - price) <= tolerance;

    const reached =
      currentPrice !== null &&
      (direction === 'BULLISH'
        ? currentPrice >= price
        : currentPrice <= price);

    const crossed =
      currentPrice !== null &&
      (direction === 'BULLISH'
        ? currentPrice > price + tolerance
        : currentPrice < price - tolerance);

    const state = this.getState(
      touched,
      reached,
      crossed,
    );

    return {
      ratio,
      label: `${this.round(ratio * 100)}%`,
      price: this.round(price),
      distanceFromPricePercentage: this.round(distance),
      state,
      touched,
      reached,
      crossed,
      relevance: this.calculateRelevance(
        ratio,
        distance,
        touched,
        reached,
      ),
    };
  }

  private getState(
    touched: boolean,
    reached: boolean,
    crossed: boolean,
  ): FibonacciProjectionTargetState {
    if (crossed) {
      return 'CROSSED';
    }

    if (reached) {
      return 'REACHED';
    }

    if (touched) {
      return 'TOUCHED';
    }

    return 'PENDING';
  }

  private calculateRelevance(
    ratio: number,
    distance: number,
    touched: boolean,
    reached: boolean,
  ): number {
    let relevance = 40;

    if (ratio === 1) {
      relevance += 20;
    } else if (ratio === 1.272) {
      relevance += 15;
    } else if (ratio === 1.618) {
      relevance += 25;
    } else if (ratio === 2) {
      relevance += 20;
    } else if (ratio === 2.618) {
      relevance += 15;
    }

    relevance += Math.max(
      0,
      20 - distance,
    );

    if (touched) {
      relevance += 20;
    }

    if (reached) {
      relevance += 10;
    }

    return Math.min(
      100,
      this.round(relevance),
    );
  }

  private calculateConfidence(
    pointA: FibonacciProjectionPoint,
    pointB: FibonacciProjectionPoint,
    pointC: FibonacciProjectionPoint,
    levelCount: number,
    currentPrice: number | null,
  ): number {
    const abRange = Math.abs(
      pointB.price - pointA.price,
    );

    const bcDistance = Math.abs(
      pointC.price - pointB.price,
    );

    let confidence = 40;

    if (abRange > 0) {
      confidence += 15;
    }

    if (bcDistance > 0) {
      confidence += 15;
    }

    if (levelCount >= 3) {
      confidence += 10;
    }

    if (levelCount >= 5) {
      confidence += 5;
    }

    if (currentPrice !== null) {
      confidence += 15;
    }

    return Math.min(
      100,
      Math.round(confidence),
    );
  }

  private validatePoints(
    pointA: FibonacciProjectionPoint,
    pointB: FibonacciProjectionPoint,
    pointC: FibonacciProjectionPoint,
  ): void {
    if (!pointA || !pointB || !pointC) {
      throw new Error(
        'Three valid Fibonacci projection points are required',
      );
    }

    for (const point of [
      pointA,
      pointB,
      pointC,
    ]) {
      if (
        !Number.isFinite(point.price) ||
        point.price <= 0
      ) {
        throw new Error(
          'Fibonacci projection point prices must be finite numbers greater than zero',
        );
      }
    }

    if (pointA.price === pointB.price) {
      throw new Error(
        'Fibonacci projection points A and B must not be equal',
      );
    }

    if (pointB.price === pointC.price) {
      throw new Error(
        'Fibonacci projection points B and C must not be equal',
      );
    }
  }

  private validateDirection(
    direction: 'BULLISH' | 'BEARISH',
  ): void {
    if (
      direction !== 'BULLISH' &&
      direction !== 'BEARISH'
    ) {
      throw new Error(
        'Fibonacci projection direction must be BULLISH or BEARISH',
      );
    }
  }

  private validateRatios(
    ratios: number[],
  ): void {
    if (!ratios.length) {
      throw new Error(
        'Fibonacci projection ratios are required',
      );
    }

    if (
      ratios.some(
        (ratio) =>
          !Number.isFinite(ratio) ||
          ratio <= 0,
      )
    ) {
      throw new Error(
        'Fibonacci projection ratios must be finite numbers greater than zero',
      );
    }
  }

  private round(
    value: number,
  ): number {
    return Number(
      value.toFixed(8),
    );
  }
}
