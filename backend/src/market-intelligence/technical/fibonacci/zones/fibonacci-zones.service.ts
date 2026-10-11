import { Injectable } from '@nestjs/common';
import {
  FibonacciZone,
  FibonacciZoneDirection,
  FibonacciZoneInteraction,
  FibonacciZoneLevelInput,
  FibonacciZoneResult,
  FibonacciZoneSource,
} from './fibonacci-zones.types';

export interface FibonacciZoneOptions {
  clusterTolerancePercentage?: number;
  approachTolerancePercentage?: number;
  maximumZoneWidthPercentage?: number;
}

const DEFAULT_CLUSTER_TOLERANCE_PERCENTAGE = 0.6;
const DEFAULT_APPROACH_TOLERANCE_PERCENTAGE = 1;
const DEFAULT_MAXIMUM_ZONE_WIDTH_PERCENTAGE = 2;

@Injectable()
export class FibonacciZonesService {
  calculate(
    levels: FibonacciZoneLevelInput[],
    currentPrice: number | null = null,
    options: FibonacciZoneOptions = {},
  ): FibonacciZoneResult {
    const clusterTolerancePercentage =
      options.clusterTolerancePercentage ??
      DEFAULT_CLUSTER_TOLERANCE_PERCENTAGE;

    const approachTolerancePercentage =
      options.approachTolerancePercentage ??
      DEFAULT_APPROACH_TOLERANCE_PERCENTAGE;

    const maximumZoneWidthPercentage =
      options.maximumZoneWidthPercentage ??
      DEFAULT_MAXIMUM_ZONE_WIDTH_PERCENTAGE;

    this.validateOptions(
      clusterTolerancePercentage,
      approachTolerancePercentage,
      maximumZoneWidthPercentage,
    );

    const normalizedLevels = this.normalizeLevels(levels);

    const clusters = this.clusterLevels(
      normalizedLevels,
      clusterTolerancePercentage,
      maximumZoneWidthPercentage,
    );

    const zones = clusters
      .map((cluster, index) =>
        this.createZone(
          cluster,
          index + 1,
          currentPrice,
          approachTolerancePercentage,
        ),
      )
      .sort(
        (a, b) =>
          b.strength - a.strength ||
          a.centerPrice - b.centerPrice,
      );

    const nearestZone =
      currentPrice === null
        ? null
        : [...zones].sort(
            (a, b) =>
              Math.abs(a.centerPrice - currentPrice) -
                Math.abs(b.centerPrice - currentPrice) ||
              a.centerPrice - b.centerPrice,
          )[0] ?? null;

    return {
      zones,
      levelCount: normalizedLevels.length,
      zoneCount: zones.length,
      currentPrice,
      nearestZone,
      confidence: this.calculateConfidence(
        normalizedLevels.length,
        zones.length,
        currentPrice,
      ),
    };
  }

  private normalizeLevels(
    levels: FibonacciZoneLevelInput[],
  ): FibonacciZoneSource[] {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error(
        'Fibonacci zone levels are required',
      );
    }

    const normalized = levels.map((level) => {
      if (!level) {
        throw new Error(
          'Invalid Fibonacci zone level',
        );
      }

      if (
        !Number.isFinite(level.price) ||
        level.price <= 0
      ) {
        throw new Error(
          'Fibonacci zone level prices must be finite numbers greater than zero',
        );
      }

      if (
        !Number.isFinite(level.ratio) ||
        level.ratio < 0
      ) {
        throw new Error(
          'Fibonacci zone ratios must be finite non-negative numbers',
        );
      }

      if (!level.label?.trim()) {
        throw new Error(
          'Fibonacci zone level labels are required',
        );
      }

      if (
        level.sourceType !== 'RETRACEMENT' &&
        level.sourceType !== 'EXTENSION' &&
        level.sourceType !== 'PROJECTION'
      ) {
        throw new Error(
          'Invalid Fibonacci zone source type',
        );
      }

      const relevance = level.relevance ?? 50;

      if (
        !Number.isFinite(relevance) ||
        relevance < 0 ||
        relevance > 100
      ) {
        throw new Error(
          'Fibonacci zone relevance must be between 0 and 100',
        );
      }

      return {
        sourceType: level.sourceType,
        ratio: this.round(level.ratio),
        label: level.label.trim(),
        price: this.round(level.price),
        relevance: this.round(relevance),
        direction:
          level.direction ?? 'NEUTRAL',
      };
    });

    return normalized.sort(
      (a, b) =>
        a.price - b.price ||
        a.sourceType.localeCompare(b.sourceType) ||
        a.ratio - b.ratio ||
        a.label.localeCompare(b.label),
    );
  }

  private clusterLevels(
    levels: FibonacciZoneSource[],
    tolerancePercentage: number,
    maximumWidthPercentage: number,
  ): FibonacciZoneSource[][] {
    const clusters: FibonacciZoneSource[][] = [];

    for (const level of levels) {
      const lastCluster =
        clusters[clusters.length - 1];

      if (!lastCluster) {
        clusters.push([level]);
        continue;
      }

      const lower =
        lastCluster[0].price;

      const upper =
        lastCluster[lastCluster.length - 1].price;

      const referencePrice =
        Math.max(
          Math.abs(level.price),
          Math.abs(upper),
          1,
        );

      const tolerance =
        referencePrice *
        (tolerancePercentage / 100);

      const candidateWidth =
        Math.max(
          level.price,
          upper,
        ) - lower;

      const maximumWidth =
        Math.max(
          level.price,
          upper,
          1,
        ) *
        (maximumWidthPercentage / 100);

      if (
        level.price <= upper + tolerance &&
        candidateWidth <= maximumWidth
      ) {
        lastCluster.push(level);
      } else {
        clusters.push([level]);
      }
    }

    return clusters;
  }

  private createZone(
    sources: FibonacciZoneSource[],
    index: number,
    currentPrice: number | null,
    approachTolerancePercentage: number,
  ): FibonacciZone {
    const lowerPrice = Math.min(
      ...sources.map((source) => source.price),
    );

    const upperPrice = Math.max(
      ...sources.map((source) => source.price),
    );

    const centerPrice =
      (lowerPrice + upperPrice) / 2;

    const width =
      upperPrice - lowerPrice;

    const sourceTypes = new Set(
      sources.map(
        (source) => source.sourceType,
      ),
    );

    const direction =
      this.calculateDirection(sources);

    const interaction =
      this.calculateInteraction(
        lowerPrice,
        upperPrice,
        currentPrice,
        approachTolerancePercentage,
      );

    const distance =
      currentPrice === null ||
      currentPrice === 0
        ? 0
        : this.round(
            Math.abs(
              ((centerPrice - currentPrice) /
                currentPrice) *
                100,
            ),
          );

    return {
      id: `FIB-ZONE-${String(index).padStart(3, '0')}`,
      lowerPrice: this.round(lowerPrice),
      upperPrice: this.round(upperPrice),
      centerPrice: this.round(centerPrice),
      width: this.round(width),
      sources,
      sourceCount: sources.length,
      uniqueSourceTypes:
        sourceTypes.size,
      strength: this.calculateStrength(
        sources,
        sourceTypes.size,
        width,
        centerPrice,
      ),
      direction,
      interaction,
      distanceFromPricePercentage:
        distance,
    };
  }

  private calculateDirection(
    sources: FibonacciZoneSource[],
  ): FibonacciZoneDirection {
    let bullish = 0;
    let bearish = 0;

    for (const source of sources) {
      if (source.direction === 'BULLISH') {
        bullish += source.relevance;
      }

      if (source.direction === 'BEARISH') {
        bearish += source.relevance;
      }
    }

    if (bullish === bearish) {
      return 'NEUTRAL';
    }

    return bullish > bearish
      ? 'BULLISH'
      : 'BEARISH';
  }

private calculateInteraction(
  lowerPrice: number,
  upperPrice: number,
  currentPrice: number | null,
  approachTolerancePercentage: number,
): FibonacciZoneInteraction {
  if (currentPrice === null) {
    return 'BELOW';
  }

  const lower = Math.min(
    lowerPrice,
    upperPrice,
  );

  const upper = Math.max(
    lowerPrice,
    upperPrice,
  );

  // Small floating-point guard for exact zone boundaries.
  const epsilon = Math.max(
    Math.abs(currentPrice) * 1e-10,
    Number.EPSILON,
  );

  // A price anywhere inside the zone, including its boundaries,
  // must always be classified as INSIDE.
  if (
    currentPrice >= lower - epsilon &&
    currentPrice <= upper + epsilon
  ) {
    return 'INSIDE';
  }

  const boundary =
    currentPrice < lower
      ? lower
      : upper;

  const referencePrice = Math.max(
    Math.abs(currentPrice),
    Math.abs(boundary),
    1,
  );

  const approachDistance =
    referencePrice *
    (approachTolerancePercentage / 100);

  if (currentPrice < lower) {
    return lower - currentPrice <=
      approachDistance
      ? 'APPROACHING'
      : 'BELOW';
  }

  return currentPrice - upper <=
    approachDistance
    ? 'APPROACHING'
    : 'ABOVE';
}

  private calculateStrength(
    sources: FibonacciZoneSource[],
    uniqueSourceTypes: number,
    width: number,
    centerPrice: number,
  ): number {
    const averageRelevance =
      sources.reduce(
        (sum, source) =>
          sum + source.relevance,
        0,
      ) / sources.length;

    const sourceScore =
      Math.min(25, sources.length * 8);

    const diversityScore =
      Math.min(
        25,
        uniqueSourceTypes * 8,
      );

    const concentrationScore =
      centerPrice <= 0
        ? 0
        : Math.max(
            0,
            20 -
              (width / centerPrice) *
                100,
          );

    return Math.min(
      100,
      this.round(
        averageRelevance * 0.5 +
          sourceScore +
          diversityScore +
          concentrationScore,
      ),
    );
  }

  private calculateConfidence(
    levelCount: number,
    zoneCount: number,
    currentPrice: number | null,
  ): number {
    if (levelCount === 0) {
      return 0;
    }

    let confidence = 40;

    if (levelCount >= 3) {
      confidence += 15;
    }

    if (levelCount >= 6) {
      confidence += 10;
    }

    if (zoneCount >= 2) {
      confidence += 10;
    }

    if (currentPrice !== null) {
      confidence += 15;
    }

    return Math.min(
      100,
      Math.round(confidence),
    );
  }

  private validateOptions(
    clusterTolerancePercentage: number,
    approachTolerancePercentage: number,
    maximumZoneWidthPercentage: number,
  ): void {
    if (
      !Number.isFinite(
        clusterTolerancePercentage,
      ) ||
      clusterTolerancePercentage <= 0
    ) {
      throw new Error(
        'Zone cluster tolerance must be greater than zero',
      );
    }

    if (
      !Number.isFinite(
        approachTolerancePercentage,
      ) ||
      approachTolerancePercentage < 0
    ) {
      throw new Error(
        'Zone approach tolerance must be non-negative',
      );
    }

    if (
      !Number.isFinite(
        maximumZoneWidthPercentage,
      ) ||
      maximumZoneWidthPercentage <= 0
    ) {
      throw new Error(
        'Maximum Fibonacci zone width must be greater than zero',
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
