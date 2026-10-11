import { Injectable } from '@nestjs/common';

import {
  MarketDataInterval,
} from '../../../domain/market.types';

import {
  TimeframeService,
} from '../../multi-timeframe/timeframe/timeframe.service';

import {
  FibonacciZone,
  FibonacciZoneDirection,
} from '../zones/fibonacci-zones.types';

import {
  FibonacciMtfAlignment,
  FibonacciMtfEvidence,
  FibonacciMtfInput,
  FibonacciMtfOptions,
  FibonacciMtfResult,
  FibonacciMtfTimeframeResult,
} from './fibonacci-mtf.types';

@Injectable()
export class FibonacciMtfService {
  private readonly defaultClusterTolerancePercentage = 1;
  private readonly defaultMaximumAlignmentWidthPercentage = 3;
  private readonly defaultMinimumTimeframeCount = 2;
  private readonly defaultMinimumAlignmentScore = 0;

  constructor(
    private readonly timeframeService: TimeframeService,
  ) {}

  calculate(
    inputs: FibonacciMtfInput[],
    currentPrice: number | null = null,
    options: FibonacciMtfOptions = {},
  ): FibonacciMtfResult {
    this.validateInputs(inputs);
    this.validateCurrentPrice(currentPrice);

    const normalizedOptions =
      this.normalizeOptions(options);

    const normalizedInputs =
      this.normalizeInputs(inputs);

    const timeframes =
      normalizedInputs.map((input) =>
        this.buildTimeframeResult(
          input,
          currentPrice,
        ),
      );

    const evidence =
      normalizedInputs.flatMap((input) =>
        input.zones.map((zone) =>
          this.toEvidence(
            input.interval,
            zone,
          ),
        ),
      );

    const alignments =
      this.buildAlignments(
        evidence,
        normalizedOptions,
      )
        .filter(
          (alignment) =>
            alignment.timeframeCount >=
              normalizedOptions.minimumTimeframeCount &&
            alignment.alignmentScore >=
              normalizedOptions.minimumAlignmentScore,
        )
        .map((alignment, index) => ({
          ...alignment,
          id: `FIB-MTF-${String(index + 1).padStart(3, '0')}`,
        }));

    const strongestAlignment =
      [...alignments].sort(
        (a, b) =>
          b.alignmentScore - a.alignmentScore ||
          b.timeframeCount - a.timeframeCount ||
          a.centerPrice - b.centerPrice,
      )[0] ?? null;

    const nearestAlignment =
      currentPrice === null
        ? null
        : [...alignments].sort(
            (a, b) =>
              Math.abs(a.centerPrice - currentPrice) -
                Math.abs(b.centerPrice - currentPrice) ||
              b.alignmentScore - a.alignmentScore ||
              a.centerPrice - b.centerPrice,
          )[0] ?? null;

    return {
      timeframes,
      alignments,
      timeframeCount: normalizedInputs.length,
      alignmentCount: alignments.length,
      currentPrice,
      strongestAlignment,
      nearestAlignment,
      confidence: this.calculateConfidence(
        normalizedInputs.length,
        alignments,
        currentPrice,
      ),
    };
  }

  private validateInputs(
    inputs: FibonacciMtfInput[],
  ): void {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new Error(
        'At least one Fibonacci MTF input is required',
      );
    }

    const intervals = inputs.map(
      (input) => input?.interval,
    );

    if (
      intervals.some(
        (interval) =>
          interval === undefined ||
          interval === null,
      )
    ) {
      throw new Error(
        'Every Fibonacci MTF input must define a timeframe',
      );
    }

    if (
      new Set(intervals).size !==
      intervals.length
    ) {
      throw new Error(
        'Duplicate Fibonacci MTF timeframes are not allowed',
      );
    }

    for (const input of inputs) {
      if (!Array.isArray(input.zones)) {
        throw new Error(
          'Fibonacci MTF zones must be an array',
        );
      }

      for (const zone of input.zones) {
        this.validateZone(zone);
      }
    }
  }

  private validateZone(
    zone: FibonacciZone,
  ): void {
    if (
      !zone ||
      typeof zone.id !== 'string' ||
      zone.id.trim() === ''
    ) {
      throw new Error(
        'Invalid Fibonacci zone',
      );
    }

    const numericValues = [
      zone.lowerPrice,
      zone.upperPrice,
      zone.centerPrice,
      zone.width,
      zone.strength,
    ];

    if (!numericValues.every(Number.isFinite)) {
      throw new Error(
        'Fibonacci zone prices and strength must be finite numbers',
      );
    }

    if (
      zone.lowerPrice <= 0 ||
      zone.upperPrice <= 0 ||
      zone.centerPrice <= 0 ||
      zone.width < 0
    ) {
      throw new Error(
        'Fibonacci zone prices must be valid positive values',
      );
    }

    if (
      zone.strength < 0 ||
      zone.strength > 100
    ) {
      throw new Error(
        'Fibonacci zone strength must be between 0 and 100',
      );
    }

    if (
      !Array.isArray(zone.sources) ||
      zone.sources.length === 0
    ) {
      throw new Error(
        'Fibonacci zone sources are required',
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
        'Current price must be null or a finite number greater than zero',
      );
    }
  }

  private normalizeOptions(
    options: FibonacciMtfOptions,
  ): Required<FibonacciMtfOptions> {
    const normalized = {
      clusterTolerancePercentage:
        options.clusterTolerancePercentage ??
        this.defaultClusterTolerancePercentage,

      maximumAlignmentWidthPercentage:
        options.maximumAlignmentWidthPercentage ??
        this.defaultMaximumAlignmentWidthPercentage,

      minimumTimeframeCount:
        options.minimumTimeframeCount ??
        this.defaultMinimumTimeframeCount,

      minimumAlignmentScore:
        options.minimumAlignmentScore ??
        this.defaultMinimumAlignmentScore,
    };

    if (
      !Number.isFinite(
        normalized.clusterTolerancePercentage,
      ) ||
      normalized.clusterTolerancePercentage <= 0
    ) {
      throw new Error(
        'Cluster tolerance percentage must be greater than zero',
      );
    }

    if (
      !Number.isFinite(
        normalized.maximumAlignmentWidthPercentage,
      ) ||
      normalized.maximumAlignmentWidthPercentage <= 0
    ) {
      throw new Error(
        'Maximum alignment width percentage must be greater than zero',
      );
    }

    if (
      !Number.isInteger(
        normalized.minimumTimeframeCount,
      ) ||
      normalized.minimumTimeframeCount <= 0
    ) {
      throw new Error(
        'Minimum timeframe count must be a positive integer',
      );
    }

    if (
      !Number.isFinite(
        normalized.minimumAlignmentScore,
      ) ||
      normalized.minimumAlignmentScore < 0 ||
      normalized.minimumAlignmentScore > 100
    ) {
      throw new Error(
        'Minimum alignment score must be between 0 and 100',
      );
    }

    return normalized;
  }

  private normalizeInputs(
    inputs: FibonacciMtfInput[],
  ): FibonacciMtfInput[] {
    return [...inputs]
      .sort(
        (a, b) =>
          this.timeframeService.get(a.interval).rank -
          this.timeframeService.get(b.interval).rank,
      )
      .map((input) => ({
        interval: input.interval,
        zones: [...input.zones].sort(
          (a, b) =>
            a.centerPrice - b.centerPrice ||
            b.strength - a.strength ||
            a.id.localeCompare(b.id),
        ),
      }));
  }

  private buildTimeframeResult(
    input: FibonacciMtfInput,
    currentPrice: number | null,
  ): FibonacciMtfTimeframeResult {
    const strongestZone =
      [...input.zones].sort(
        (a, b) =>
          b.strength - a.strength ||
          a.centerPrice - b.centerPrice ||
          a.id.localeCompare(b.id),
      )[0] ?? null;

    const nearestZone =
      currentPrice === null
        ? null
        : [...input.zones].sort(
            (a, b) =>
              Math.abs(
                a.centerPrice - currentPrice,
              ) -
                Math.abs(
                  b.centerPrice - currentPrice,
                ) ||
              b.strength - a.strength ||
              a.id.localeCompare(b.id),
          )[0] ?? null;

    return {
      interval: input.interval,
      zoneCount: input.zones.length,
      strongestZone,
      nearestZone,
    };
  }

  private toEvidence(
    interval: MarketDataInterval,
    zone: FibonacciZone,
  ): FibonacciMtfEvidence {
    return {
      interval,
      zoneId: zone.id,
      centerPrice: zone.centerPrice,
      lowerPrice: zone.lowerPrice,
      upperPrice: zone.upperPrice,
      strength: zone.strength,
      direction: zone.direction,
      sourceCount: zone.sourceCount,
      uniqueSourceTypes: zone.uniqueSourceTypes,
    };
  }

  private buildAlignments(
    evidence: FibonacciMtfEvidence[],
    options: Required<FibonacciMtfOptions>,
  ): FibonacciMtfAlignment[] {
    const sortedEvidence =
      [...evidence].sort(
        (a, b) =>
          a.centerPrice - b.centerPrice ||
          this.timeframeService.get(a.interval).rank -
            this.timeframeService.get(b.interval).rank ||
          a.zoneId.localeCompare(b.zoneId),
      );

    const clusters:
      FibonacciMtfEvidence[][] = [];

    for (const item of sortedEvidence) {
      const matchingCluster =
        clusters.find(
          (cluster) => {
            const center =
              cluster.reduce(
                (sum, entry) =>
                  sum + entry.centerPrice,
                0,
              ) / cluster.length;

            const distancePercentage =
              (Math.abs(
                item.centerPrice - center,
              ) / center) *
              100;

            const lowerPrice =
              Math.min(
                ...cluster.map(
                  (entry) =>
                    entry.lowerPrice,
                ),
                item.lowerPrice,
              );

            const upperPrice =
              Math.max(
                ...cluster.map(
                  (entry) =>
                    entry.upperPrice,
                ),
                item.upperPrice,
              );

            const widthPercentage =
              ((upperPrice - lowerPrice) /
                center) *
              100;

            return (
              distancePercentage <=
                options.clusterTolerancePercentage &&
              widthPercentage <=
                options.maximumAlignmentWidthPercentage
            );
          },
        );

      if (matchingCluster) {
        matchingCluster.push(item);
      } else {
        clusters.push([item]);
      }
    }

    return clusters
      .map((cluster) =>
        this.createAlignment(cluster),
      )
      .sort(
        (a, b) =>
          a.centerPrice - b.centerPrice ||
          b.alignmentScore -
            a.alignmentScore,
      );
  }

  private createAlignment(
    evidence: FibonacciMtfEvidence[],
  ): FibonacciMtfAlignment {
    const lowerPrice =
      Math.min(
        ...evidence.map(
          (item) => item.lowerPrice,
        ),
      );

    const upperPrice =
      Math.max(
        ...evidence.map(
          (item) => item.upperPrice,
        ),
      );

    const centerPrice =
      evidence.reduce(
        (sum, item) =>
          sum + item.centerPrice,
        0,
      ) / evidence.length;

    const intervals =
      this.timeframeService.sort(
        Array.from(
          new Set(
            evidence.map(
              (item) => item.interval,
            ),
          ),
        ),
      );

    const timeframeCount =
      intervals.length;

    const totalSourceCount =
      evidence.reduce(
        (sum, item) =>
          sum + item.sourceCount,
        0,
      );

    const averageZoneStrength =
      evidence.reduce(
        (sum, item) =>
          sum + item.strength,
        0,
      ) / evidence.length;

    const direction =
      this.calculateDirection(
        evidence,
      );

    const alignmentScore =
      this.calculateAlignmentScore(
        timeframeCount,
        averageZoneStrength,
        totalSourceCount,
      );

    return {
      id: '',
      lowerPrice,
      upperPrice,
      centerPrice: Number(
        centerPrice.toFixed(8),
      ),
      width: Number(
        (upperPrice - lowerPrice).toFixed(8),
      ),
      evidence,
      timeframeCount,
      intervals,
      totalSourceCount,
      averageZoneStrength: Number(
        averageZoneStrength.toFixed(8),
      ),
      direction,
      alignmentScore,
    };
  }

  private calculateDirection(
    evidence: FibonacciMtfEvidence[],
  ): FibonacciZoneDirection {
    const scores: Record<
      FibonacciZoneDirection,
      number
    > = {
      BULLISH: 0,
      BEARISH: 0,
      NEUTRAL: 0,
    };

    for (const item of evidence) {
      scores[item.direction] += Math.max(
        0,
        Math.min(100, item.strength),
      );
    }

    const maxScore =
      Math.max(
        ...Object.values(scores),
      );

    const winners =
      (
        Object.keys(scores) as
          FibonacciZoneDirection[]
      ).filter(
        (direction) =>
          scores[direction] ===
          maxScore,
      );

    return winners.length === 1
      ? winners[0]
      : 'NEUTRAL';
  }

  private calculateAlignmentScore(
    timeframeCount: number,
    averageZoneStrength: number,
    totalSourceCount: number,
  ): number {
    const timeframeScore =
      Math.min(
        50,
        timeframeCount * 15,
      );

    const strengthScore =
      Math.min(
        30,
        averageZoneStrength * 0.3,
      );

    const sourceScore =
      Math.min(
        20,
        totalSourceCount * 4,
      );

    return Number(
      Math.min(
        100,
        timeframeScore +
          strengthScore +
          sourceScore,
      ).toFixed(8),
    );
  }

  private calculateConfidence(
    timeframeCount: number,
    alignments: FibonacciMtfAlignment[],
    currentPrice: number | null,
  ): number {
    if (alignments.length === 0) {
      return 0;
    }

    let confidence = 30;

    if (timeframeCount >= 2) {
      confidence += 25;
    }

    if (
      alignments.some(
        (alignment) =>
          alignment.timeframeCount >= 3,
      )
    ) {
      confidence += 20;
    }

    if (currentPrice !== null) {
      confidence += 10;
    }

    if (
      alignments.some(
        (alignment) =>
          alignment.alignmentScore >= 75,
      )
    ) {
      confidence += 15;
    }

    return Math.min(
      100,
      confidence,
    );
  }
}

