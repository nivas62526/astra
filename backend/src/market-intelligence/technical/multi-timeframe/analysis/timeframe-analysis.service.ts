import { Injectable } from '@nestjs/common';

import {
  MarketSnapshot,
} from '../../../domain/market.types';

import {
  MarketRegimeDetectionService,
} from '../../../market-regime/market-regime-detection.service';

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

