import { Injectable } from '@nestjs/common';

import {
  MarketDataInterval,
} from '../../../domain/market.types';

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

    const strongestCount =
      Math.max(...Object.values(counts));

    const agreementScore =
      this.round(
        (strongestCount /
          analyses.length) *
          100,
      );

    const weightedTrendScores: Record<
      TimeframeTrend,
      number
    > = {
      BULLISH: 0,
      BEARISH: 0,
      NEUTRAL: 0,
    };

    for (const analysis of analyses) {
      const confidence = Math.max(
        0,
        Math.min(
          100,
          analysis.confidence,
        ),
      );

      weightedTrendScores[
        analysis.trend
      ] += confidence;
    }

    const dominantTrend =
      this.getDominantWeightedTrend(
        weightedTrendScores,
      );

    const totalWeight =
      Object.values(
        weightedTrendScores,
      ).reduce(
        (sum, value) =>
          sum + value,
        0,
      );

    const dominantWeight =
      weightedTrendScores[
        dominantTrend
      ];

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

  private getDominantWeightedTrend(
    scores: Record<
      TimeframeTrend,
      number
    >,
  ): TimeframeTrend {
    const trends: TimeframeTrend[] = [
      'BULLISH',
      'BEARISH',
      'NEUTRAL',
    ];

    let dominantTrend:
      TimeframeTrend = 'NEUTRAL';

    let highestScore = -1;

    for (const trend of trends) {
      const score =
        scores[trend];

      if (score > highestScore) {
        highestScore = score;
        dominantTrend = trend;
      }
    }

    const highestTrends =
      trends.filter(
        (trend) =>
          scores[trend] ===
          highestScore,
      );

    if (highestTrends.length > 1) {
      return 'NEUTRAL';
    }

    return dominantTrend;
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

    const groups:
      MarketDataInterval[][] = [];

    for (
      const bullishInterval of bullish
    ) {
      for (
        const bearishInterval of bearish
      ) {
        groups.push([
          bullishInterval,
          bearishInterval,
        ]);
      }
    }

    return groups;
  }

  private round(
    value: number,
  ): number {
    return Number(
      value.toFixed(8),
    );
  }
}
