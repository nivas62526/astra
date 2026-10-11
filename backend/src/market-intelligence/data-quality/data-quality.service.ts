import { Injectable } from '@nestjs/common';

import {
  DataQualityIssue,
  DataQualityResult,
  MarketCandle,
  MarketSnapshot,
} from '../domain/market.types';

@Injectable()
export class MarketDataQualityService {
  validate(snapshot: MarketSnapshot): DataQualityResult {
    const issues: DataQualityIssue[] = [];

    if (!snapshot.instrument.symbol.trim()) {
      issues.push({
        code: 'INVALID_SYMBOL',
        severity: 'ERROR',
        message: 'Market instrument symbol cannot be empty.',
      });
    }

    const seenTimestamps = new Set<string>();

    let previousTimestamp: number | null = null;

    for (const candle of snapshot.candles) {
      this.validateCandle(candle, issues);

      if (seenTimestamps.has(candle.timestamp)) {
        issues.push({
          code: 'DUPLICATE_TIMESTAMP',
          severity: 'ERROR',
          message: `Duplicate candle timestamp: ${candle.timestamp}`,
          timestamp: candle.timestamp,
        });
      }

      seenTimestamps.add(candle.timestamp);

      const timestamp = Date.parse(candle.timestamp);

      if (!Number.isFinite(timestamp)) {
        continue;
      }

      if (
        previousTimestamp !== null &&
        timestamp < previousTimestamp
      ) {
        issues.push({
          code: 'OUT_OF_ORDER',
          severity: 'ERROR',
          message: 'Market candles are not ordered chronologically.',
          timestamp: candle.timestamp,
        });
      }

      previousTimestamp = timestamp;
    }

    const errorCount = issues.filter(
      (issue) => issue.severity === 'ERROR',
    ).length;

    const warningCount = issues.filter(
      (issue) => issue.severity === 'WARNING',
    ).length;

    const totalChecks = Math.max(
      snapshot.candles.length * 5,
      1,
    );

    const penalty =
      ((errorCount * 2 + warningCount) / totalChecks) * 100;

    const score = Math.max(
      0,
      Math.min(100, 100 - penalty),
    );

    return {
      valid: errorCount === 0,
      score: Number(score.toFixed(2)),
      issues,
    };
  }

  private validateCandle(
    candle: MarketCandle,
    issues: DataQualityIssue[],
  ): void {
    if (!Number.isFinite(Date.parse(candle.timestamp))) {
      issues.push({
        code: 'INVALID_TIMESTAMP',
        severity: 'ERROR',
        message: `Invalid candle timestamp: ${candle.timestamp}`,
        timestamp: candle.timestamp,
      });
    }

    const prices = [
      candle.open,
      candle.high,
      candle.low,
      candle.close,
    ];

    if (prices.some((price) => !Number.isFinite(price))) {
      issues.push({
        code: 'INVALID_OHLC',
        severity: 'ERROR',
        message: 'OHLC contains a non-numeric value.',
        timestamp: candle.timestamp,
      });
      return;
    }

    if (prices.some((price) => price <= 0)) {
      issues.push({
        code: 'NEGATIVE_PRICE',
        severity: 'ERROR',
        message: 'Market prices must be greater than zero.',
        timestamp: candle.timestamp,
      });
    }

    if (
      candle.high < candle.low ||
      candle.high < candle.open ||
      candle.high < candle.close ||
      candle.low > candle.open ||
      candle.low > candle.close
    ) {
      issues.push({
        code: 'INVALID_OHLC',
        severity: 'ERROR',
        message: 'OHLC relationship is mathematically invalid.',
        timestamp: candle.timestamp,
      });
    }

    if (!Number.isFinite(candle.volume) || candle.volume < 0) {
      issues.push({
        code: 'NEGATIVE_VOLUME',
        severity: 'ERROR',
        message: 'Volume must be a non-negative number.',
        timestamp: candle.timestamp,
      });
    }
  }
}
