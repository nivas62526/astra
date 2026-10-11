import { Injectable } from '@nestjs/common';

import { MarketSnapshot } from '../../domain/market.types';

import {
  BreakoutEvidence,
  BreakoutDirection,
  PivotLevels,
  SupportResistanceFeatures,
  SupportResistanceLevel,
  SupportResistanceSource,
  SupportResistanceType,
  SupportResistanceZone,
} from './support-resistance.types';

export interface SupportResistanceOptions {
  swingWindow?: number;
  clusterTolerancePercentage?: number;
  maxLevelsPerSide?: number;
  zoneWidthPercentage?: number;
}

interface RawLevel {
  type: SupportResistanceType;
  price: number;
  touches: number;
  source: SupportResistanceSource;
}

@Injectable()
export class SupportResistanceService {
  calculate(
    snapshot: MarketSnapshot,
    options: SupportResistanceOptions = {},
  ): SupportResistanceFeatures {
    const swingWindow = options.swingWindow ?? 2;
    const clusterTolerancePercentage =
      options.clusterTolerancePercentage ?? 0.5;
    const maxLevelsPerSide =
      options.maxLevelsPerSide ?? 10;
    const zoneWidthPercentage =
      options.zoneWidthPercentage ?? 0.25;

    this.validateOptions(
      swingWindow,
      clusterTolerancePercentage,
      maxLevelsPerSide,
      zoneWidthPercentage,
    );

    const candles = snapshot.candles;

    if (candles.length === 0) {
      return this.emptyResult(snapshot.interval);
    }

    const currentPrice =
      candles[candles.length - 1].close;

    const pivots =
      this.calculatePivotLevelsFromPreviousCandle(
        candles,
      );

    if (candles.length < swingWindow * 2 + 1) {
      return {
        interval: snapshot.interval,
        currentPrice: this.round(currentPrice),
        levels: [],
        supportLevels: [],
        resistanceLevels: [],
        zones: [],
        pivots,
        breakout: {
          direction: 'NONE',
          level: null,
          percentageBeyondLevel: 0,
          confirmed: false,
        },
        strongestSupport: null,
        strongestResistance: null,
        confidence: 20,
      };
    }

    const swingLevels = this.detectSwingLevels(
      candles,
      swingWindow,
    );

    const pivotLevels = this.createPivotLevels(
      pivots,
      currentPrice,
    );

    const levels = this.mergeLevels(
      swingLevels,
      pivotLevels,
      currentPrice,
      clusterTolerancePercentage,
    );

    const supportLevels = levels
      .filter(
        (level) =>
          level.type === 'SUPPORT',
      )
      .sort(
        (a, b) =>
          b.strength - a.strength ||
          b.price - a.price,
      )
      .slice(0, maxLevelsPerSide);

    const resistanceLevels = levels
      .filter(
        (level) =>
          level.type === 'RESISTANCE',
      )
      .sort(
        (a, b) =>
          b.strength - a.strength ||
          a.price - b.price,
      )
      .slice(0, maxLevelsPerSide);

    const finalLevels = [
      ...supportLevels,
      ...resistanceLevels,
    ].sort(
      (a, b) =>
        a.price - b.price,
    );

    const zones = this.createZones(
      finalLevels,
      zoneWidthPercentage,
    );

    const breakout = this.detectBreakout(
      candles,
      finalLevels,
    );

    const strongestSupport =
      this.findStrongestRelevantLevel(
        supportLevels,
        currentPrice,
        'SUPPORT',
      );

    const strongestResistance =
      this.findStrongestRelevantLevel(
        resistanceLevels,
        currentPrice,
        'RESISTANCE',
      );

    const confidence =
      this.calculateConfidence(
        candles.length,
        finalLevels.length,
        supportLevels.length,
        resistanceLevels.length,
        breakout,
      );

    return {
      interval: snapshot.interval,
      currentPrice: this.round(currentPrice),
      levels: finalLevels,
      supportLevels,
      resistanceLevels,
      zones,
      pivots,
      breakout,
      strongestSupport,
      strongestResistance,
      confidence,
    };
  }

  private detectSwingLevels(
    candles: MarketSnapshot['candles'],
    swingWindow: number,
  ): RawLevel[] {
    const levels: RawLevel[] = [];

    for (
      let index = swingWindow;
      index <
      candles.length - swingWindow;
      index += 1
    ) {
      const current = candles[index];

      let isSwingHigh = true;
      let isSwingLow = true;

      for (
        let offset = 1;
        offset <= swingWindow;
        offset += 1
      ) {
        const left = candles[index - offset];
        const right = candles[index + offset];

        if (
          current.high <= left.high ||
          current.high < right.high
        ) {
          isSwingHigh = false;
        }

        if (
          current.low >= left.low ||
          current.low > right.low
        ) {
          isSwingLow = false;
        }
      }

      if (isSwingHigh) {
        levels.push({
          type: 'RESISTANCE',
          price: current.high,
          touches: 1,
          source: 'SWING',
        });
      }

      if (isSwingLow) {
        levels.push({
          type: 'SUPPORT',
          price: current.low,
          touches: 1,
          source: 'SWING',
        });
      }
    }

    return levels;
  }

  private createPivotLevels(
    pivots: PivotLevels,
    currentPrice: number,
  ): RawLevel[] {
    const levels: RawLevel[] = [];

    const supportCandidates = [
      pivots.support1,
      pivots.support2,
      pivots.support3,
    ];

    const resistanceCandidates = [
      pivots.resistance1,
      pivots.resistance2,
      pivots.resistance3,
    ];

    for (const price of supportCandidates) {
      if (price > 0 && price <= currentPrice) {
        levels.push({
          type: 'SUPPORT',
          price,
          touches: 1,
          source: 'PIVOT',
        });
      }
    }

    for (const price of resistanceCandidates) {
      if (price > 0 && price >= currentPrice) {
        levels.push({
          type: 'RESISTANCE',
          price,
          touches: 1,
          source: 'PIVOT',
        });
      }
    }

    return levels;
  }

  private mergeLevels(
    swingLevels: RawLevel[],
    pivotLevels: RawLevel[],
    currentPrice: number,
    tolerancePercentage: number,
  ): SupportResistanceLevel[] {
    const grouped: RawLevel[][] = [];

    const allLevels = [
      ...swingLevels,
      ...pivotLevels,
    ].sort(
      (a, b) =>
        a.price - b.price,
    );

    for (const level of allLevels) {
      const existingGroup = grouped.find(
        (group) =>
          group[0].type === level.type &&
          this.percentageDistance(
            group[0].price,
            level.price,
          ) <= tolerancePercentage,
      );

      if (existingGroup) {
        existingGroup.push(level);
      } else {
        grouped.push([level]);
      }
    }

    return grouped.map(
      (group) =>
        this.buildMergedLevel(
          group,
          currentPrice,
        ),
    );
  }

  private buildMergedLevel(
    group: RawLevel[],
    currentPrice: number,
  ): SupportResistanceLevel {
    const totalWeight = group.reduce(
      (sum, level) =>
        sum +
        (level.source === 'SWING'
          ? 2
          : 1),
      0,
    );

    const weightedPrice =
      group.reduce(
        (sum, level) =>
          sum +
          level.price *
            (level.source === 'SWING'
              ? 2
              : 1),
        0,
      ) / totalWeight;

    const touches = group.reduce(
      (sum, level) =>
        sum + level.touches,
      0,
    );

    const hasSwing = group.some(
      (level) =>
        level.source === 'SWING',
    );

    const hasPivot = group.some(
      (level) =>
        level.source === 'PIVOT',
    );

    let strength =
      touches * 15;

    if (hasSwing) {
      strength += 20;
    }

    if (hasPivot) {
      strength += 10;
    }

    if (hasSwing && hasPivot) {
      strength += 15;
    }

    strength = Math.min(
      100,
      strength,
    );

    return {
      type: group[0].type,
      price: this.round(weightedPrice),
      strength,
      touches,
      source:
        hasSwing && hasPivot
          ? 'SWING'
          : group[0].source,
      distanceFromPricePercentage:
        this.round(
          this.percentageDistance(
            currentPrice,
            weightedPrice,
          ),
        ),
      broken: false,
    };
  }

  private createZones(
    levels: SupportResistanceLevel[],
    widthPercentage: number,
  ): SupportResistanceZone[] {
    return levels.map(
      (level) => {
        const halfWidth =
          level.price *
          (widthPercentage / 100) /
          2;

        return {
          type: level.type,
          lower: this.round(
            level.price - halfWidth,
          ),
          upper: this.round(
            level.price + halfWidth,
          ),
          center: this.round(
            level.price,
          ),
          strength: level.strength,
          touches: level.touches,
        };
      },
    );
  }

  private detectBreakout(
    candles: MarketSnapshot['candles'],
    levels: SupportResistanceLevel[],
  ): BreakoutEvidence {
    if (candles.length < 2) {
      return {
        direction: 'NONE',
        level: null,
        percentageBeyondLevel: 0,
        confirmed: false,
      };
    }

    const previousClose =
      candles[candles.length - 2].close;

    const currentClose =
      candles[candles.length - 1].close;

    const previousHigh =
      candles[candles.length - 2].high;

    const previousLow =
      candles[candles.length - 2].low;

    /*
     * Primary detection:
     * Check confirmed crossings of generated
     * support/resistance levels.
     */
    const resistanceBreaks =
      levels
        .filter(
          (level) =>
            level.type === 'RESISTANCE',
        )
        .filter(
          (level) =>
            previousClose <= level.price &&
            currentClose > level.price,
        )
        .sort(
          (a, b) =>
            a.price - b.price,
        );

    if (resistanceBreaks.length > 0) {
      const level =
        resistanceBreaks[0];

      return {
        direction: 'BREAKOUT',
        level: this.round(level.price),
        percentageBeyondLevel:
          this.round(
            this.percentageBeyondLevel(
              level.price,
              currentClose,
            ),
          ),
        confirmed: true,
      };
    }

    const supportBreaks =
      levels
        .filter(
          (level) =>
            level.type === 'SUPPORT',
        )
        .filter(
          (level) =>
            previousClose >= level.price &&
            currentClose < level.price,
        )
        .sort(
          (a, b) =>
            b.price - a.price,
        );

    if (supportBreaks.length > 0) {
      const level =
        supportBreaks[0];

      return {
        direction: 'BREAKDOWN',
        level: this.round(level.price),
        percentageBeyondLevel:
          this.round(
            this.percentageBeyondLevel(
              level.price,
              currentClose,
            ),
          ),
        confirmed: true,
      };
    }

    /*
     * Secondary structure confirmation:
     *
     * If clustering did not retain the immediately
     * preceding candle's structural high/low, use
     * that completed candle as a direct breakout/
     * breakdown reference.
     *
     * This prevents a valid structural breakout from
     * disappearing merely because the level was not
     * represented in the final clustered set.
     */
    if (
      previousClose <= previousHigh &&
      currentClose > previousHigh
    ) {
      return {
        direction: 'BREAKOUT',
        level: this.round(previousHigh),
        percentageBeyondLevel:
          this.round(
            this.percentageBeyondLevel(
              previousHigh,
              currentClose,
            ),
          ),
        confirmed: true,
      };
    }

    if (
      previousClose >= previousLow &&
      currentClose < previousLow
    ) {
      return {
        direction: 'BREAKDOWN',
        level: this.round(previousLow),
        percentageBeyondLevel:
          this.round(
            this.percentageBeyondLevel(
              previousLow,
              currentClose,
            ),
          ),
        confirmed: true,
      };
    }

    return {
      direction: 'NONE',
      level: null,
      percentageBeyondLevel: 0,
      confirmed: false,
    };
  }
  private calculatePivotLevelsFromPreviousCandle(
    candles: MarketSnapshot['candles'],
  ): PivotLevels {
    const source =
      candles[candles.length - 2];

    return this.calculatePivotLevels(
      source.high,
      source.low,
      source.close,
    );
  }
  private calculatePivotLevels(
    high: number,
    low: number,
    close: number,
  ): PivotLevels {
    const pivot =
      (high + low + close) / 3;

    const resistance1 =
      2 * pivot - low;

    const support1 =
      2 * pivot - high;

    const resistance2 =
      pivot + (high - low);

    const support2 =
      pivot - (high - low);

    const resistance3 =
      high + 2 * (pivot - low);

    const support3 =
      low - 2 * (high - pivot);

    return {
      pivot: this.round(pivot),
      resistance1: this.round(resistance1),
      resistance2: this.round(resistance2),
      resistance3: this.round(resistance3),
      support1: this.round(support1),
      support2: this.round(support2),
      support3: this.round(support3),
    };
  }

  private findStrongestRelevantLevel(
    levels: SupportResistanceLevel[],
    currentPrice: number,
    type:
      | 'SUPPORT'
      | 'RESISTANCE',
  ): SupportResistanceLevel | null {
    const relevant = levels.filter(
      (level) => {
        if (type === 'SUPPORT') {
          return level.price <= currentPrice;
        }

        return level.price >= currentPrice;
      },
    );

    if (relevant.length === 0) {
      return null;
    }

    return [...relevant].sort(
      (a, b) =>
        b.strength - a.strength ||
        this.percentageDistance(
          currentPrice,
          a.price,
        ) -
          this.percentageDistance(
            currentPrice,
            b.price,
          ),
    )[0];
  }

  private calculateConfidence(
    candleCount: number,
    levelCount: number,
    supportCount: number,
    resistanceCount: number,
    breakout: BreakoutEvidence,
  ): number {
    if (candleCount < 5) {
      return 20;
    }

    let confidence = 35;

    if (candleCount >= 20) {
      confidence += 20;
    } else if (candleCount >= 10) {
      confidence += 10;
    }

    if (levelCount >= 2) {
      confidence += 10;
    }

    if (
      supportCount > 0 &&
      resistanceCount > 0
    ) {
      confidence += 10;
    }

    if (breakout.confirmed) {
      confidence += 15;
    }

    return Math.min(
      100,
      confidence,
    );
  }

  private percentageBeyondLevel(
    level: number,
    price: number,
  ): number {
    if (level === 0) {
      return 0;
    }

    return (
      Math.abs(
        (price - level) / level,
      ) * 100
    );
  }

  private percentageDistance(
    first: number,
    second: number,
  ): number {
    if (first === 0) {
      return 0;
    }

    return (
      Math.abs(
        (second - first) / first,
      ) * 100
    );
  }

  private validateOptions(
    swingWindow: number,
    tolerance: number,
    maxLevels: number,
    zoneWidth: number,
  ): void {
    if (
      !Number.isInteger(swingWindow) ||
      swingWindow <= 0
    ) {
      throw new Error(
        'swingWindow must be a positive integer',
      );
    }

    if (
      !Number.isFinite(tolerance) ||
      tolerance <= 0
    ) {
      throw new Error(
        'clusterTolerancePercentage must be greater than zero',
      );
    }

    if (
      !Number.isInteger(maxLevels) ||
      maxLevels <= 0
    ) {
      throw new Error(
        'maxLevelsPerSide must be a positive integer',
      );
    }

    if (
      !Number.isFinite(zoneWidth) ||
      zoneWidth <= 0
    ) {
      throw new Error(
        'zoneWidthPercentage must be greater than 0',
      );
    }
  }

  private emptyResult(
    interval: MarketSnapshot['interval'],
  ): SupportResistanceFeatures {
    return {
      interval,
      currentPrice: null,
      levels: [],
      supportLevels: [],
      resistanceLevels: [],
      zones: [],
      pivots: null,
      breakout: {
        direction: 'NONE',
        level: null,
        percentageBeyondLevel: 0,
        confirmed: false,
      },
      strongestSupport: null,
      strongestResistance: null,
      confidence: 0,
    };
  }

  private round(
    value: number,
  ): number {
    return Number(
      value.toFixed(8),
    );
  }
}





