import { Injectable } from '@nestjs/common';
import { FibonacciSwingPair } from '../swing/fibonacci-swing.types';
import {
  FibonacciExtensionLevel,
  FibonacciExtensionResult,
  FibonacciExtensionTargetState,
} from './fibonacci-extension.types';

export interface FibonacciExtensionOptions {
  ratios?: number[];
}

const DEFAULT_EXTENSION_RATIOS = [
  1.272,
  1.618,
  2,
  2.618,
  3.618,
  4.236,
];

@Injectable()
export class FibonacciExtensionService {
  calculate(
    pair: FibonacciSwingPair,
    currentPrice: number | null = null,
    options: FibonacciExtensionOptions = {},
  ): FibonacciExtensionResult {
    this.validatePair(pair);

    const ratios = [
      ...(options.ratios ?? DEFAULT_EXTENSION_RATIOS),
    ];

    this.validateRatios(ratios);

    const range = Math.abs(pair.high.price - pair.low.price);

    const levels = ratios
      .sort((a, b) => a - b)
      .map((ratio) =>
        this.createLevel(
          pair,
          ratio,
          currentPrice,
          range,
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
      direction: pair.direction,
      swingLow: pair.low.price,
      swingHigh: pair.high.price,
      range: this.round(range),
      currentPrice,
      levels,
      nearestTarget,
      reachedTargets,
      confidence: this.calculateConfidence(
        pair,
        levels.length,
        currentPrice,
      ),
    };
  }

  private createLevel(
    pair: FibonacciSwingPair,
    ratio: number,
    currentPrice: number | null,
    range: number,
  ): FibonacciExtensionLevel {
    const price = this.calculateTargetPrice(
      pair,
      ratio,
      range,
    );

    const distance =
      currentPrice === null || currentPrice === 0
        ? 0
        : Math.abs(
            ((price - currentPrice) / currentPrice) * 100,
          );

    const tolerance = Math.max(
      range * 0.001,
      price * 0.0001,
    );

    const touched =
      currentPrice !== null &&
      Math.abs(currentPrice - price) <= tolerance;

    const reached =
      currentPrice !== null &&
      (pair.direction === 'BULLISH'
        ? currentPrice >= price
        : currentPrice <= price);

    const crossed =
      currentPrice !== null &&
      (pair.direction === 'BULLISH'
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

  private calculateTargetPrice(
    pair: FibonacciSwingPair,
    ratio: number,
    range: number,
  ): number {
    if (pair.direction === 'BULLISH') {
      return pair.low.price + range * ratio;
    }

    return pair.high.price - range * ratio;
  }

  private getState(
    touched: boolean,
    reached: boolean,
    crossed: boolean,
  ): FibonacciExtensionTargetState {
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

    if (ratio === 1.272) {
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
    pair: FibonacciSwingPair,
    levelCount: number,
    currentPrice: number | null,
  ): number {
    let confidence =
      40 + Math.min(
        30,
        pair.strength * 0.3,
      );

    if (levelCount >= 4) {
      confidence += 10;
    }

    if (levelCount >= 6) {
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

  private validatePair(
    pair: FibonacciSwingPair,
  ): void {
    if (!pair?.low || !pair?.high) {
      throw new Error(
        'A valid Fibonacci swing pair is required',
      );
    }

    if (
      !Number.isFinite(pair.low.price) ||
      !Number.isFinite(pair.high.price)
    ) {
      throw new Error(
        'Fibonacci anchor prices must be finite numbers',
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

    if (
      pair.low.price === pair.high.price
    ) {
      throw new Error(
        'Fibonacci anchor prices must not be equal',
      );
    }

    if (
      pair.direction !== 'BULLISH' &&
      pair.direction !== 'BEARISH'
    ) {
      throw new Error(
        'Fibonacci direction must be BULLISH or BEARISH',
      );
    }
  }

  private validateRatios(
    ratios: number[],
  ): void {
    if (!ratios.length) {
      throw new Error(
        'Fibonacci extension ratios are required',
      );
    }

    if (
      ratios.some(
        (ratio) =>
          !Number.isFinite(ratio) ||
          ratio <= 1,
      )
    ) {
      throw new Error(
        'Fibonacci extension ratios must be finite numbers greater than 1',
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
