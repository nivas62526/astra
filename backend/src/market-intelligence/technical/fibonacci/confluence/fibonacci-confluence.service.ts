import { Injectable } from '@nestjs/common';

import {
  FibonacciZone,
  FibonacciZoneDirection,
  FibonacciZoneInteraction,
} from '../zones/fibonacci-zones.types';

import {
  FibonacciConfluence,
  FibonacciConfluenceOptions,
  FibonacciConfluenceResult,
  FibonacciConfluenceSource,
} from './fibonacci-confluence.types';

const DEFAULT_MINIMUM_SOURCE_COUNT = 2;
const DEFAULT_MINIMUM_UNIQUE_SOURCE_TYPES = 2;
const DEFAULT_MINIMUM_STRENGTH = 0;

@Injectable()
export class FibonacciConfluenceService {
  calculate(
    zones: FibonacciZone[],
    currentPrice: number | null = null,
    options: FibonacciConfluenceOptions = {},
  ): FibonacciConfluenceResult {
    this.validateOptions(options);
    this.validateCurrentPrice(currentPrice);

    if (!Array.isArray(zones)) {
      throw new Error('Fibonacci zones are required');
    }

    const minimumSourceCount =
      options.minimumSourceCount ??
      DEFAULT_MINIMUM_SOURCE_COUNT;

    const minimumUniqueSourceTypes =
      options.minimumUniqueSourceTypes ??
      DEFAULT_MINIMUM_UNIQUE_SOURCE_TYPES;

    const minimumStrength =
      options.minimumStrength ??
      DEFAULT_MINIMUM_STRENGTH;

    const normalizedZones =
      this.normalizeZones(zones);

    const confluences = normalizedZones
      .filter(
        (zone) =>
          zone.sourceCount >= minimumSourceCount &&
          zone.uniqueSourceTypes >=
            minimumUniqueSourceTypes &&
          zone.strength >= minimumStrength,
      )
      .map((zone, index) =>
        this.createConfluence(
          zone,
          index + 1,
          currentPrice,
        ),
      );

    const strongestConfluence =
      [...confluences].sort(
        (a, b) =>
          b.strength - a.strength ||
          a.centerPrice - b.centerPrice,
      )[0] ?? null;

    const nearestConfluence =
      currentPrice === null
        ? null
        : [...confluences].sort(
            (a, b) =>
              Math.abs(
                a.centerPrice - currentPrice,
              ) -
                Math.abs(
                  b.centerPrice - currentPrice,
                ) ||
              a.centerPrice - b.centerPrice,
          )[0] ?? null;

    return {
      confluences,
      zoneCount: normalizedZones.length,
      confluenceCount: confluences.length,
      currentPrice,
      strongestConfluence,
      nearestConfluence,
      confidence:
        this.calculateConfidence(
          normalizedZones,
          confluences,
          currentPrice,
        ),
    };
  }

  private normalizeZones(
    zones: FibonacciZone[],
  ): FibonacciZone[] {
    return zones
      .map((zone) => {
        if (
          !zone ||
          !Array.isArray(zone.sources) ||
          zone.sources.length === 0
        ) {
          throw new Error(
            'Invalid Fibonacci zone',
          );
        }

        if (
          ![
            zone.lowerPrice,
            zone.upperPrice,
            zone.centerPrice,
            zone.width,
            zone.strength,
          ].every(Number.isFinite)
        ) {
          throw new Error(
            'Fibonacci zone prices and strength must be finite numbers',
          );
        }

        if (
          zone.lowerPrice <= 0 ||
          zone.upperPrice <= 0 ||
          zone.centerPrice <= 0
        ) {
          throw new Error(
            'Fibonacci zone prices must be greater than zero',
          );
        }

        return {
          ...zone,
          sources: zone.sources.map(
            (source) => ({
              ...source,
            }),
          ),
        };
      })
      .sort(
        (a, b) =>
          b.strength - a.strength ||
          a.centerPrice - b.centerPrice,
      );
  }

  private createConfluence(
    zone: FibonacciZone,
    index: number,
    currentPrice: number | null,
  ): FibonacciConfluence {
    const sources: FibonacciConfluenceSource[] =
      zone.sources.map((source) => ({
        ...source,
      }));

    const uniqueSourceTypes =
      new Set(
        sources.map(
          (source) => source.sourceType,
        ),
      ).size;

    const uniqueRatios =
      new Set(
        sources.map(
          (source) => source.ratio,
        ),
      ).size;

    const direction =
      this.calculateDirection(sources);

    const interaction =
      this.calculateInteraction(
        zone.lowerPrice,
        zone.upperPrice,
        currentPrice,
      );

    const distanceFromPricePercentage =
      currentPrice === null ||
      currentPrice === 0
        ? 0
        : this.round(
            Math.abs(
              ((zone.centerPrice -
                currentPrice) /
                currentPrice) *
                100,
            ),
          );

    return {
      id: `FIB-CONFLUENCE-${String(index).padStart(3, '0')}`,

      lowerPrice: this.round(
        zone.lowerPrice,
      ),

      upperPrice: this.round(
        zone.upperPrice,
      ),

      centerPrice: this.round(
        zone.centerPrice,
      ),

      width: this.round(zone.width),

      sources,

      sourceCount: sources.length,

      uniqueSourceTypes,

      uniqueRatios,

      direction,

      interaction,

      distanceFromPricePercentage,

      strength:
        this.calculateStrength(
          zone,
          uniqueSourceTypes,
          uniqueRatios,
        ),
    };
  }

  private calculateDirection(
    sources: FibonacciConfluenceSource[],
  ): FibonacciZoneDirection {
    let bullish = 0;
    let bearish = 0;

    for (const source of sources) {
      if (
        source.direction === 'BULLISH'
      ) {
        bullish += source.relevance;
      }

      if (
        source.direction === 'BEARISH'
      ) {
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
  ): FibonacciZoneInteraction {
    if (currentPrice === null) {
      return 'BELOW';
    }

    const epsilon = Math.max(
      Math.abs(currentPrice) * 1e-10,
      Number.EPSILON,
    );

    if (
      currentPrice >=
        lowerPrice - epsilon &&
      currentPrice <=
        upperPrice + epsilon
    ) {
      return 'INSIDE';
    }

    const boundary =
      currentPrice < lowerPrice
        ? lowerPrice
        : upperPrice;

    const approachDistance =
      Math.max(
        Math.abs(currentPrice),
        Math.abs(boundary),
        1,
      ) * 0.01;

    if (currentPrice < lowerPrice) {
      return lowerPrice - currentPrice <=
        approachDistance
        ? 'APPROACHING'
        : 'BELOW';
    }

    return currentPrice - upperPrice <=
      approachDistance
      ? 'APPROACHING'
      : 'ABOVE';
  }

  private calculateStrength(
    zone: FibonacciZone,
    uniqueSourceTypes: number,
    uniqueRatios: number,
  ): number {
    const sourceScore = Math.min(
      20,
      zone.sourceCount * 7,
    );

    const sourceDiversityScore =
      Math.min(
        30,
        uniqueSourceTypes * 10,
      );

    const ratioDiversityScore =
      Math.min(
        15,
        uniqueRatios * 5,
      );

    const structuralScore =
      zone.strength * 0.35;

    return Math.min(
      100,
      this.round(
        structuralScore +
          sourceScore +
          sourceDiversityScore +
          ratioDiversityScore,
      ),
    );
  }

  private calculateConfidence(
    zones: FibonacciZone[],
    confluences: FibonacciConfluence[],
    currentPrice: number | null,
  ): number {
    if (zones.length === 0) {
      return 0;
    }

    let confidence = 35;

    if (confluences.length > 0) {
      confidence += 25;
    }

    if (
      confluences.some(
        (item) =>
          item.uniqueSourceTypes >= 3,
      )
    ) {
      confidence += 20;
    }

    if (currentPrice !== null) {
      confidence += 15;
    }

    if (
      confluences.some(
        (item) =>
          item.interaction === 'INSIDE',
      )
    ) {
      confidence += 5;
    }

    return Math.min(
      100,
      Math.round(confidence),
    );
  }

  private validateOptions(
    options: FibonacciConfluenceOptions,
  ): void {
    const sourceCount =
      options.minimumSourceCount ??
      DEFAULT_MINIMUM_SOURCE_COUNT;

    const sourceTypes =
      options.minimumUniqueSourceTypes ??
      DEFAULT_MINIMUM_UNIQUE_SOURCE_TYPES;

    const strength =
      options.minimumStrength ??
      DEFAULT_MINIMUM_STRENGTH;

    if (
      !Number.isInteger(sourceCount) ||
      sourceCount < 1
    ) {
      throw new Error(
        'Minimum confluence source count must be a positive integer',
      );
    }

    if (
      !Number.isInteger(sourceTypes) ||
      sourceTypes < 1
    ) {
      throw new Error(
        'Minimum confluence source types must be a positive integer',
      );
    }

    if (
      !Number.isFinite(strength) ||
      strength < 0 ||
      strength > 100
    ) {
      throw new Error(
        'Minimum confluence strength must be between 0 and 100',
      );
    }
  }

  private validateCurrentPrice(
    currentPrice: number | null,
  ): void {
    if (
      currentPrice !== null &&
      (!Number.isFinite(currentPrice) ||
        currentPrice <= 0)
    ) {
      throw new Error(
        'Fibonacci confluence current price must be greater than zero',
      );
    }
  }

  private round(value: number): number {
    return Number(value.toFixed(8));
  }
}


