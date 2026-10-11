import { Injectable } from '@nestjs/common';

import {
  MarketDataInterval,
} from '../../../domain/market.types';

import {
  TimeframeService,
} from '../timeframe/timeframe.service';

import {
  TimeframeDataReference,
  TimeframeAlignmentResult,
} from './timeframe-alignment.types';

@Injectable()
export class TimeframeAlignmentService {
  constructor(
    private readonly timeframeService: TimeframeService,
  ) {}

  align(
    references: TimeframeDataReference[],
  ): TimeframeAlignmentResult[] {
    const validReferences = references.filter(
      (reference) => reference.interval !== 'TICK',
    );

    const parsedTimestamps = validReferences
      .map((reference) => ({
        reference,
        timestamp: this.parseTimestamp(
          reference.latestTimestamp,
        ),
      }))
      .filter(
        (item): item is {
          reference: TimeframeDataReference;
          timestamp: number;
        } => item.timestamp !== null,
      );

    const referenceTimestamp =
      parsedTimestamps.length > 0
        ? Math.max(
            ...parsedTimestamps.map(
              (item) => item.timestamp,
            ),
          )
        : null;

    return validReferences.map((reference) =>
      this.buildResult(
        reference,
        referenceTimestamp,
      ),
    );
  }

  private buildResult(
    reference: TimeframeDataReference,
    referenceTimestamp: number | null,
  ): TimeframeAlignmentResult {
    if (!reference.latestTimestamp) {
      return {
        interval: reference.interval,
        status: 'MISSING',
        latestTimestamp: null,
        referenceTimestamp:
          referenceTimestamp === null
            ? null
            : new Date(
                referenceTimestamp,
              ).toISOString(),
        ageMilliseconds: null,
      };
    }

    const latestTimestamp = this.parseTimestamp(
      reference.latestTimestamp,
    );

    if (latestTimestamp === null) {
      return {
        interval: reference.interval,
        status: 'INVALID',
        latestTimestamp: reference.latestTimestamp,
        referenceTimestamp:
          referenceTimestamp === null
            ? null
            : new Date(
                referenceTimestamp,
              ).toISOString(),
        ageMilliseconds: null,
      };
    }

    if (referenceTimestamp === null) {
      return {
        interval: reference.interval,
        status: 'ALIGNED',
        latestTimestamp: new Date(
          latestTimestamp,
        ).toISOString(),
        referenceTimestamp: new Date(
          latestTimestamp,
        ).toISOString(),
        ageMilliseconds: 0,
      };
    }

    const ageMilliseconds = Math.max(
      0,
      referenceTimestamp - latestTimestamp,
    );

    const definition =
      this.timeframeService.get(
        reference.interval,
      );

    const tolerance =
      definition.durationMinutes *
      60_000;

    const staleThreshold =
      Math.max(tolerance * 2, 60_000);

    return {
      interval: reference.interval,
      status:
        ageMilliseconds <= tolerance
          ? 'ALIGNED'
          : ageMilliseconds <= staleThreshold
            ? 'STALE'
            : 'STALE',
      latestTimestamp: new Date(
        latestTimestamp,
      ).toISOString(),
      referenceTimestamp: new Date(
        referenceTimestamp,
      ).toISOString(),
      ageMilliseconds,
    };
  }

  private parseTimestamp(
    value: string | null,
  ): number | null {
    if (!value) {
      return null;
    }

    const timestamp = Date.parse(value);

    return Number.isFinite(timestamp)
      ? timestamp
      : null;
  }
}
