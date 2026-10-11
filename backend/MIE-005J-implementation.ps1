$ErrorActionPreference = 'Stop'

function Write-AstraFile {
    param(
        [string]$Path,
        [string]$Content
    )

    $parent = Split-Path -Parent $Path
    New-Item -ItemType Directory -Force $parent | Out-Null
    Set-Content -Path $Path -Value $Content -Encoding UTF8
}

$root = "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend"

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\alignment\timeframe-alignment.types.ts" @'
import {
  MarketDataInterval,
} from '../../../domain/market.types';

export type TimeframeDataStatus =
  | 'ALIGNED'
  | 'STALE'
  | 'MISSING'
  | 'INVALID';

export interface TimeframeDataReference {
  interval: MarketDataInterval;
  latestTimestamp: string | null;
  fetchedAt: string | null;
}

export interface TimeframeAlignmentResult {
  interval: MarketDataInterval;
  status: TimeframeDataStatus;
  latestTimestamp: string | null;
  referenceTimestamp: string | null;
  ageMilliseconds: number | null;
}
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\alignment\timeframe-alignment.service.ts" @'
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
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\analysis\timeframe-analysis.types.ts" @'
import {
  MarketDataInterval,
} from '../../../domain/market.types';

export type TimeframeTrend =
  | 'BULLISH'
  | 'BEARISH'
  | 'NEUTRAL';

export interface TimeframeAnalysis {
  interval: MarketDataInterval;
  trend: TimeframeTrend;
  confidence: number;
  dataQualityScore: number;
  latestTimestamp: string;
  evidenceCount: number;
}

export interface MultiTimeframeAnalysisInput {
  interval: MarketDataInterval;
  trend: TimeframeTrend;
  confidence: number;
  dataQualityScore: number;
  latestTimestamp: string;
  evidenceCount: number;
}
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\analysis\timeframe-analysis.service.ts" @'
import { Injectable } from '@nestjs/common';

import {
  MarketSnapshot,
} from '../../../domain/market.types';

import {
  MarketRegimeDetectionService,
} from '../../market-regime/market-regime-detection.service';

import {
  TimeframeAnalysis,
} from './timeframe-analysis.types';

@Injectable()
export class TimeframeAnalysisService {
  constructor(
    private readonly regimeService: MarketRegimeDetectionService,
  ) {}

  analyze(
    snapshot: MarketSnapshot,
  ): TimeframeAnalysis {
    const latestCandle =
      snapshot.candles[
        snapshot.candles.length - 1
      ];

    if (!latestCandle) {
      return {
        interval: snapshot.interval,
        trend: 'NEUTRAL',
        confidence: 0,
        dataQualityScore:
          snapshot.dataQuality?.score ?? 0,
        latestTimestamp: '',
        evidenceCount: 0,
      };
    }

    const regime =
      this.regimeService.detect(snapshot);

    const dataQualityScore =
      snapshot.dataQuality?.score ?? 100;

    const confidence = Math.min(
      regime.confidence,
      dataQualityScore,
    );

    return {
      interval: snapshot.interval,
      trend: regime.trend,
      confidence: Number(
        confidence.toFixed(8),
      ),
      dataQualityScore: Number(
        dataQualityScore.toFixed(8),
      ),
      latestTimestamp:
        latestCandle.timestamp,
      evidenceCount:
        regime.evidence.candleCount,
    };
  }
}
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\confluence\timeframe-confluence.types.ts" @'
import {
  MarketDataInterval,
} from '../../../domain/market.types';

import {
  TimeframeTrend,
} from '../analysis/timeframe-analysis.types';

export type ConfluenceState =
  | 'ALIGNED'
  | 'MIXED'
  | 'CONFLICTING'
  | 'INSUFFICIENT';

export interface TimeframeConfluenceResult {
  state: ConfluenceState;
  dominantTrend: TimeframeTrend;
  agreementScore: number;
  weightedAgreementScore: number;
  bullishTimeframes: MarketDataInterval[];
  bearishTimeframes: MarketDataInterval[];
  neutralTimeframes: MarketDataInterval[];
  conflicts: MarketDataInterval[][];
}
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\confluence\timeframe-confluence.service.ts" @'
import { Injectable } from '@nestjs/common';

import {
  TimeframeAnalysis,
  TimeframeTrend,
} from '../analysis/timeframe-analysis.types';

import {
  TimeframeService,
} from '../timeframe/timeframe.service';

import {
  TimeframeConfluenceResult,
} from './timeframe-confluence.types';

@Injectable()
export class TimeframeConfluenceService {
  constructor(
    private readonly timeframeService: TimeframeService,
  ) {}

  calculate(
    analyses: TimeframeAnalysis[],
  ): TimeframeConfluenceResult {
    if (analyses.length === 0) {
      return {
        state: 'INSUFFICIENT',
        dominantTrend: 'NEUTRAL',
        agreementScore: 0,
        weightedAgreementScore: 0,
        bullishTimeframes: [],
        bearishTimeframes: [],
        neutralTimeframes: [],
        conflicts: [],
      };
    }

    const bullishTimeframes =
      analyses
        .filter(
          (analysis) =>
            analysis.trend === 'BULLISH',
        )
        .map(
          (analysis) =>
            analysis.interval,
        );

    const bearishTimeframes =
      analyses
        .filter(
          (analysis) =>
            analysis.trend === 'BEARISH',
        )
        .map(
          (analysis) =>
            analysis.interval,
        );

    const neutralTimeframes =
      analyses
        .filter(
          (analysis) =>
            analysis.trend === 'NEUTRAL',
        )
        .map(
          (analysis) =>
            analysis.interval,
        );

    const counts: Record<
      TimeframeTrend,
      number
    > = {
      BULLISH: bullishTimeframes.length,
      BEARISH: bearishTimeframes.length,
      NEUTRAL: neutralTimeframes.length,
    };

    const dominantTrend =
      this.getDominantTrend(counts);

    const strongestCount =
      Math.max(...Object.values(counts));

    const agreementScore =
      this.round(
        (strongestCount /
          analyses.length) *
          100,
      );

    const totalWeight =
      analyses.reduce(
        (sum, analysis) =>
          sum + Math.max(0, analysis.confidence),
        0,
      );

    const dominantWeight =
      analyses
        .filter(
          (analysis) =>
            analysis.trend === dominantTrend,
        )
        .reduce(
          (sum, analysis) =>
            sum + Math.max(0, analysis.confidence),
          0,
        );

    const weightedAgreementScore =
      totalWeight === 0
        ? 0
        : this.round(
            (dominantWeight /
              totalWeight) *
              100,
          );

    const hasBullish =
      bullishTimeframes.length > 0;

    const hasBearish =
      bearishTimeframes.length > 0;

    let state:
      | 'ALIGNED'
      | 'MIXED'
      | 'CONFLICTING'
      | 'INSUFFICIENT';

    if (analyses.length < 2) {
      state = 'INSUFFICIENT';
    } else if (
      hasBullish &&
      hasBearish
    ) {
      state = 'CONFLICTING';
    } else if (
      weightedAgreementScore >= 75
    ) {
      state = 'ALIGNED';
    } else {
      state = 'MIXED';
    }

    return {
      state,
      dominantTrend,
      agreementScore,
      weightedAgreementScore,
      bullishTimeframes,
      bearishTimeframes,
      neutralTimeframes,
      conflicts:
        this.detectConflicts(
          bullishTimeframes,
          bearishTimeframes,
        ),
    };
  }

  private getDominantTrend(
    counts: Record<
      TimeframeTrend,
      number
    >,
  ): TimeframeTrend {
    if (
      counts.BULLISH > counts.BEARISH &&
      counts.BULLISH > counts.NEUTRAL
    ) {
      return 'BULLISH';
    }

    if (
      counts.BEARISH > counts.BULLISH &&
      counts.BEARISH > counts.NEUTRAL
    ) {
      return 'BEARISH';
    }

    return 'NEUTRAL';
  }

  private detectConflicts(
    bullish: MarketDataInterval[],
    bearish: MarketDataInterval[],
  ): MarketDataInterval[][] {
    if (
      bullish.length === 0 ||
      bearish.length === 0
    ) {
      return [];
    }

    const groups: MarketDataInterval[][] = [];

    for (const bullishInterval of bullish) {
      for (const bearishInterval of bearish) {
        groups.push([
          bullishInterval,
          bearishInterval,
        ]);
      }
    }

    return groups;
  }

  private round(value: number): number {
    return Number(
      value.toFixed(8),
    );
  }
}
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\multi-timeframe.types.ts" @'
import {
  MarketDataInterval,
  MarketSnapshot,
} from '../../domain/market.types';

import {
  TimeframeAlignmentResult,
} from './alignment/timeframe-alignment.types';

import {
  TimeframeAnalysis,
} from './analysis/timeframe-analysis.types';

import {
  TimeframeConfluenceResult,
} from './confluence/timeframe-confluence.types';

export interface MultiTimeframeInput {
  snapshots: MarketSnapshot[];
}

export interface MultiTimeframeResult {
  intervals: MarketDataInterval[];
  analyses: TimeframeAnalysis[];
  alignment: TimeframeAlignmentResult[];
  confluence: TimeframeConfluenceResult;
}
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\multi-timeframe.service.ts" @'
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
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\timeframe.service.spec.ts" @'
import { TimeframeService } from './timeframe/timeframe.service';

describe('TimeframeService', () => {
  const service = new TimeframeService();

  it('returns the configured timeframe definition', () => {
    const result = service.get('1H');

    expect(result.durationMinutes).toBe(60);
    expect(result.category).toBe('INTRADAY');
    expect(result.candleBased).toBe(true);
  });

  it('sorts timeframes from lower to higher timeframe', () => {
    expect(
      service.sort([
        '1D',
        '5M',
        '1H',
        '1M',
      ]),
    ).toEqual([
      '1M',
      '5M',
      '1H',
      '1D',
    ]);
  });

  it('identifies higher and lower timeframes', () => {
    expect(
      service.isHigher('1D', '1H'),
    ).toBe(true);

    expect(
      service.isLower('5M', '1H'),
    ).toBe(true);
  });

  it('rejects unsupported timeframes', () => {
    expect(() =>
      service.get('4H' as never),
    ).toThrow(
      'Unsupported market timeframe: 4H',
    );
  });

  it('marks TICK as non-candle based', () => {
    expect(
      service.get('TICK').candleBased,
    ).toBe(false);
  });
});
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\alignment\timeframe-alignment.service.spec.ts" @'
import { TimeframeAlignmentService } from './timeframe-alignment.service';
import { TimeframeService } from '../timeframe/timeframe.service';

describe('TimeframeAlignmentService', () => {
  const service =
    new TimeframeAlignmentService(
      new TimeframeService(),
    );

  it('marks compatible timeframe timestamps as aligned', () => {
    const result = service.align([
      {
        interval: '1H',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:01:00.000Z',
      },
      {
        interval: '15M',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:01:00.000Z',
      },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0].status).toBe('ALIGNED');
    expect(result[1].status).toBe('ALIGNED');
  });

  it('allows normal higher-timeframe age within its candle duration', () => {
    const result = service.align([
      {
        interval: '1D',
        latestTimestamp:
          '2026-09-28T00:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
      {
        interval: '1H',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
    ]);

    const daily =
      result.find(
        (item) =>
          item.interval === '1D',
      );

    expect(daily?.status).toBe(
      'ALIGNED',
    );
  });

  it('marks materially older timeframe data as stale', () => {
    const result = service.align([
      {
        interval: '5M',
        latestTimestamp:
          '2026-09-28T08:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
      {
        interval: '1H',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
    ]);

    const fiveMinute =
      result.find(
        (item) =>
          item.interval === '5M',
      );

    expect(
      fiveMinute?.status,
    ).toBe('STALE');
  });

  it('marks missing timestamps as missing', () => {
    const result = service.align([
      {
        interval: '1H',
        latestTimestamp: null,
        fetchedAt: null,
      },
    ]);

    expect(result[0].status).toBe(
      'MISSING',
    );
  });

  it('marks malformed timestamps as invalid', () => {
    const result = service.align([
      {
        interval: '1H',
        latestTimestamp: 'not-a-date',
        fetchedAt: null,
      },
    ]);

    expect(result[0].status).toBe(
      'INVALID',
    );
  });

  it('ignores TICK in candle alignment', () => {
    const result = service.align([
      {
        interval: 'TICK',
        latestTimestamp:
          '2026-09-28T10:00:00.000Z',
        fetchedAt:
          '2026-09-28T10:00:00.000Z',
      },
    ]);

    expect(result).toEqual([]);
  });
});
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\confluence\timeframe-confluence.service.spec.ts" @'
import { TimeframeConfluenceService } from './timeframe-confluence.service';
import { TimeframeService } from '../timeframe/timeframe.service';
import { TimeframeAnalysis } from '../analysis/timeframe-analysis.types';

describe('TimeframeConfluenceService', () => {
  const service =
    new TimeframeConfluenceService(
      new TimeframeService(),
    );

  const analysis = (
    interval:
      | '1M'
      | '5M'
      | '15M'
      | '30M'
      | '1H'
      | '1D'
      | '1W',
    trend:
      | 'BULLISH'
      | 'BEARISH'
      | 'NEUTRAL',
    confidence = 80,
  ): TimeframeAnalysis => ({
    interval,
    trend,
    confidence,
    dataQualityScore: 100,
    latestTimestamp:
      '2026-09-28T10:00:00.000Z',
    evidenceCount: 20,
  });

  it('returns insufficient for no analyses', () => {
    const result =
      service.calculate([]);

    expect(result.state).toBe(
      'INSUFFICIENT',
    );
    expect(result.agreementScore).toBe(0);
  });

  it('detects aligned bullish timeframes', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH'),
        analysis('1H', 'BULLISH'),
        analysis('15M', 'BULLISH'),
        analysis('5M', 'NEUTRAL'),
      ]);

    expect(result.state).toBe('ALIGNED');
    expect(result.dominantTrend).toBe(
      'BULLISH',
    );
    expect(
      result.agreementScore,
    ).toBe(75);
    expect(
      result.weightedAgreementScore,
    ).toBe(75);
  });

  it('detects aligned bearish timeframes', () => {
    const result =
      service.calculate([
        analysis('1D', 'BEARISH'),
        analysis('1H', 'BEARISH'),
        analysis('15M', 'BEARISH'),
        analysis('5M', 'NEUTRAL'),
      ]);

    expect(result.state).toBe('ALIGNED');
    expect(result.dominantTrend).toBe(
      'BEARISH',
    );
  });

  it('detects true bullish-bearish conflict', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH', 90),
        analysis('1H', 'BULLISH', 80),
        analysis('15M', 'BEARISH', 70),
        analysis('5M', 'BEARISH', 60),
      ]);

    expect(result.state).toBe(
      'CONFLICTING',
    );
    expect(
      result.bullishTimeframes,
    ).toEqual(['1D', '1H']);
    expect(
      result.bearishTimeframes,
    ).toEqual(['15M', '5M']);
    expect(
      result.conflicts,
    ).toHaveLength(4);
  });

  it('detects mixed evidence when no direct bullish-bearish conflict exists', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH', 60),
        analysis('1H', 'NEUTRAL', 60),
        analysis('15M', 'NEUTRAL', 60),
        analysis('5M', 'BEARISH', 10),
      ]);

    expect(result.state).toBe(
      'CONFLICTING',
    );
  });

  it('preserves individual timeframe evidence', () => {
    const result =
      service.calculate([
        analysis('1D', 'BULLISH', 91),
        analysis('1H', 'BEARISH', 42),
      ]);

    expect(
      result.bullishTimeframes,
    ).toContain('1D');
    expect(
      result.bearishTimeframes,
    ).toContain('1H');
    expect(
      result.weightedAgreementScore,
    ).toBeGreaterThan(50);
  });
});
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\analysis\timeframe-analysis.service.spec.ts" @'
import { TimeframeAnalysisService } from './timeframe-analysis.service';
import { MarketRegimeDetectionService } from '../../market-regime/market-regime-detection.service';
import { MarketSnapshot } from '../../../domain/market.types';

describe('TimeframeAnalysisService', () => {
  const service =
    new TimeframeAnalysisService(
      new MarketRegimeDetectionService(),
    );

  const createSnapshot = (
    interval:
      | '5M'
      | '15M'
      | '1H'
      | '1D',
    closes: number[],
  ): MarketSnapshot => ({
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'TEST',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval,
    candles: closes.map(
      (close, index) => ({
        timestamp: new Date(
          Date.UTC(
            2026,
            8,
            28,
            index,
          ),
        ).toISOString(),
        open: close - 1,
        high: close + 1,
        low: close - 2,
        close,
        volume: 1000 + index * 100,
      }),
    ),
    source: 'TEST',
    fetchedAt:
      '2026-09-28T12:00:00.000Z',
    dataQuality: {
      valid: true,
      score: 100,
      issues: [],
    },
  });

  it('derives bullish trend evidence from the existing regime engine', () => {
    const result = service.analyze(
      createSnapshot(
        '1H',
        [
          100, 101, 102, 103, 104,
          105, 106, 107, 108, 110,
        ],
      ),
    );

    expect(result.interval).toBe('1H');
    expect(result.trend).toBe('BULLISH');
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.dataQualityScore).toBe(100);
    expect(result.evidenceCount).toBe(10);
  });

  it('caps confidence by data quality', () => {
    const snapshot =
      createSnapshot(
        '1D',
        [
          100, 101, 102, 103, 104,
          105, 106, 107, 108, 110,
        ],
      );

    snapshot.dataQuality = {
      valid: true,
      score: 40,
      issues: [],
    };

    const result =
      service.analyze(snapshot);

    expect(result.confidence).toBe(40);
  });

  it('returns insufficient evidence for empty candles', () => {
    const snapshot =
      createSnapshot('15M', []);

    const result =
      service.analyze(snapshot);

    expect(result.trend).toBe('NEUTRAL');
    expect(result.confidence).toBe(0);
    expect(result.evidenceCount).toBe(0);
  });
});
'@

Write-AstraFile "$root\src\market-intelligence\technical\multi-timeframe\multi-timeframe.service.spec.ts" @'
import { BadRequestException } from '@nestjs/common';

import { MultiTimeframeService } from './multi-timeframe.service';
import { TimeframeAlignmentService } from './alignment/timeframe-alignment.service';
import { TimeframeAnalysisService } from './analysis/timeframe-analysis.service';
import { TimeframeConfluenceService } from './confluence/timeframe-confluence.service';
import { TimeframeService } from './timeframe/timeframe.service';
import { MarketRegimeDetectionService } from '../../market-regime/market-regime-detection.service';
import { MarketSnapshot } from '../../domain/market.types';

describe('MultiTimeframeService', () => {
  const timeframeService =
    new TimeframeService();

  const service =
    new MultiTimeframeService(
      new TimeframeAlignmentService(
        timeframeService,
      ),
      new TimeframeAnalysisService(
        new MarketRegimeDetectionService(),
      ),
      new TimeframeConfluenceService(
        timeframeService,
      ),
    );

  const snapshot = (
    interval:
      | '5M'
      | '15M'
      | '1H'
      | '1D',
    closes: number[],
    latestHour: number,
  ): MarketSnapshot => ({
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'TEST',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval,
    candles: closes.map(
      (close, index) => ({
        timestamp: new Date(
          Date.UTC(
            2026,
            8,
            28,
            latestHour,
            index,
          ),
        ).toISOString(),
        open: close - 1,
        high: close + 1,
        low: close - 2,
        close,
        volume: 1000 + index * 100,
      }),
    ),
    source: 'TEST',
    fetchedAt:
      '2026-09-28T12:00:00.000Z',
    dataQuality: {
      valid: true,
      score: 100,
      issues: [],
    },
  });

  it('analyzes multiple timeframes as one evidence set', () => {
    const result =
      service.analyze([
        snapshot(
          '1D',
          [
            100, 101, 102, 103, 104,
            105, 106, 107, 108, 110,
          ],
          0,
        ),
        snapshot(
          '1H',
          [
            100, 101, 102, 103, 104,
            105, 106, 107, 108, 110,
          ],
          10,
        ),
        snapshot(
          '15M',
          [
            110, 109, 108, 107, 106,
            105, 104, 103, 102, 100,
          ],
          10,
        ),
      ]);

    expect(result.intervals).toEqual([
      '1D',
      '1H',
      '15M',
    ]);

    expect(result.analyses).toHaveLength(3);
    expect(result.alignment).toHaveLength(3);
    expect(result.confluence.state).toBe(
      'CONFLICTING',
    );
  });

  it('rejects empty timeframe input', () => {
    expect(() =>
      service.analyze([]),
    ).toThrow(BadRequestException);
  });

  it('rejects duplicate timeframes', () => {
    expect(() =>
      service.analyze([
        snapshot(
          '1H',
          [100, 101],
          10,
        ),
        snapshot(
          '1H',
          [100, 101],
          10,
        ),
      ]),
    ).toThrow(
      'Duplicate market timeframes are not allowed.',
    );
  });

  it('rejects invalid candle timestamps', () => {
    const invalid =
      snapshot(
        '1H',
        [100, 101],
        10,
      );

    invalid.candles[0].timestamp =
      'invalid';

    expect(() =>
      service.analyze([invalid]),
    ).toThrow(
      'Invalid candle timestamp detected for 1H.',
    );
  });

  it('ignores TICK for candle-based multi-timeframe analysis', () => {
    const tickSnapshot = {
      instrument: {
        symbol: 'TEST_ASSET',
        exchange: 'TEST',
        assetType: 'EQUITY',
        currency: 'INR',
      },
      interval: 'TICK' as const,
      candles: [],
      source: 'TEST',
      fetchedAt:
        '2026-09-28T12:00:00.000Z',
    };

    const result =
      service.analyze([
        tickSnapshot,
      ]);

    expect(result.intervals).toEqual([]);
    expect(result.analyses).toEqual([]);
    expect(
      result.confluence.state,
    ).toBe('INSUFFICIENT');
  });
});
'@

Write-Host ""
Write-Host "MIE-005J files created successfully." -ForegroundColor Green
Write-Host ""
Write-Host "Run these commands next:" -ForegroundColor Cyan
Write-Host "npx jest src/market-intelligence/technical/multi-timeframe --runInBand"
Write-Host "npm run build"
