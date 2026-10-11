import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';

import {
  MarketSnapshot,
} from '../../domain/market.types';

import {
  TimeframeAlignmentService,
} from './alignment/timeframe-alignment.service';

import {
  TimeframeAnalysisService,
} from './analysis/timeframe-analysis.service';

import {
  TimeframeConfluenceService,
} from './confluence/timeframe-confluence.service';

import {
  MultiTimeframeResult,
} from './multi-timeframe.types';

@Injectable()
export class MultiTimeframeService {
  constructor(
    private readonly alignmentService:
      TimeframeAlignmentService,
    private readonly analysisService:
      TimeframeAnalysisService,
    private readonly confluenceService:
      TimeframeConfluenceService,
  ) {}

  analyze(
    snapshots: MarketSnapshot[],
  ): MultiTimeframeResult {
    this.validateSnapshots(snapshots);

    const candleSnapshots =
      snapshots.filter(
        (snapshot) =>
          snapshot.interval !== 'TICK',
      );

    const analyses =
      candleSnapshots.map(
        (snapshot) =>
          this.analysisService.analyze(
            snapshot,
          ),
      );

    const alignment =
      this.alignmentService.align(
        candleSnapshots.map(
          (snapshot) => ({
            interval:
              snapshot.interval,
            latestTimestamp:
              snapshot.candles.length > 0
                ? snapshot.candles[
                    snapshot.candles.length - 1
                  ].timestamp
                : null,
            fetchedAt:
              snapshot.fetchedAt,
          }),
        ),
      );

    const confluence =
      this.confluenceService.calculate(
        analyses.filter(
          (analysis) =>
            analysis.latestTimestamp !== '',
        ),
      );

    return {
      intervals:
        candleSnapshots.map(
          (snapshot) =>
            snapshot.interval,
        ),
      analyses,
      alignment,
      confluence,
    };
  }

  private validateSnapshots(
    snapshots: MarketSnapshot[],
  ): void {
    if (snapshots.length === 0) {
      throw new BadRequestException(
        'At least one market timeframe snapshot is required.',
      );
    }

    const intervals = snapshots.map(
      (snapshot) =>
        snapshot.interval,
    );

    const uniqueIntervals =
      new Set(intervals);

    if (
      uniqueIntervals.size !==
      intervals.length
    ) {
      throw new BadRequestException(
        'Duplicate market timeframes are not allowed.',
      );
    }

    for (const snapshot of snapshots) {
      if (
        snapshot.candles.length === 0
      ) {
        continue;
      }

      const timestamps =
        snapshot.candles.map(
          (candle) =>
            Date.parse(
              candle.timestamp,
            ),
        );

      if (
        timestamps.some(
          (timestamp) =>
            !Number.isFinite(timestamp),
        )
      ) {
        throw new BadRequestException(
          `Invalid candle timestamp detected for ${snapshot.interval}.`,
        );
      }
    }
  }
}
