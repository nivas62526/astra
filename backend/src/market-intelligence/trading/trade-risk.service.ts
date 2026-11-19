import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  ProposalExecutionMode,
  ProposalSide,
  RiskCheck,
  TradeRiskContext,
  TradeRiskDecision,
  TradeRiskPolicy,
} from './trade-proposal.types';

const LIVE_EXECUTION_BLOCKED_REASON =
  'Live broker execution is disabled pending authoritative Groww/compliance approval (Phase 12).';

@Injectable()
export class TradeRiskService {
  private readonly policy: TradeRiskPolicy;

  constructor(configService: ConfigService) {
    this.policy = {
      version: 'TRADE-RISK-1.0',
      maxRiskPerTradeInr: configService.get<number>(
        'trading.maxRiskPerTradeInr',
        5_000,
      ),
      maxQuantity: 1_000,
      minConfidence: 0.55,
      minRewardRiskRatio: 1.5,
      maxDataAgeMinutes: 15,
      duplicateWindowMinutes: 10,
      marketHoursIst: '09:15-15:30',
      liveExecutionEnabled: false,
      liveExecutionBlockedReason: LIVE_EXECUTION_BLOCKED_REASON,
    };
  }

  getPolicy(): TradeRiskPolicy {
    return { ...this.policy };
  }

  evaluate(
    input: {
      side: ProposalSide;
      entryPrice: number;
      stopPrice: number;
      targetPrice: number;
      quantity: number;
      confidence: number;
      executionMode: ProposalExecutionMode;
    },
    context: TradeRiskContext,
  ): TradeRiskDecision {
    const checks: RiskCheck[] = [];
    const add = (
      code: string,
      passed: boolean,
      severity: RiskCheck['severity'],
      reason: string,
    ) => checks.push({ code, passed, severity, reason });

    const stopDistance = Math.abs(input.entryPrice - input.stopPrice);
    const targetDistance = Math.abs(input.targetPrice - input.entryPrice);
    const maxLoss = stopDistance * input.quantity;
    const rewardRiskRatio =
      stopDistance === 0 ? 0 : targetDistance / stopDistance;

    add(
      'PRICE_POSITIVE',
      input.entryPrice > 0 && input.stopPrice > 0 && input.targetPrice > 0,
      'ERROR',
      'Entry, stop and target must all be positive prices.',
    );

    const directionValid =
      input.side === 'LONG'
        ? input.stopPrice < input.entryPrice &&
          input.targetPrice > input.entryPrice
        : input.stopPrice > input.entryPrice &&
          input.targetPrice < input.entryPrice;

    add(
      'STOP_AND_TARGET_DIRECTION',
      directionValid,
      'ERROR',
      input.side === 'LONG'
        ? 'A LONG proposal requires stop < entry < target.'
        : 'A SHORT proposal requires target < entry < stop.',
    );

    add(
      'QUANTITY_RANGE',
      Number.isInteger(input.quantity) &&
        input.quantity >= 1 &&
        input.quantity <= this.policy.maxQuantity,
      'ERROR',
      `Quantity must be an integer between 1 and ${this.policy.maxQuantity}.`,
    );

    add(
      'MAX_LOSS_LIMIT',
      maxLoss <= this.policy.maxRiskPerTradeInr,
      'ERROR',
      `Maximum loss ${maxLoss.toFixed(2)} INR exceeds the ${this.policy.maxRiskPerTradeInr} INR per-trade limit.`,
    );

    add(
      'REWARD_RISK_RATIO',
      rewardRiskRatio >= this.policy.minRewardRiskRatio,
      'ERROR',
      `Reward-to-risk ratio ${rewardRiskRatio.toFixed(2)} is below the ${this.policy.minRewardRiskRatio.toFixed(2)} minimum.`,
    );

    add(
      'CONFIDENCE_FLOOR',
      input.confidence >= this.policy.minConfidence && input.confidence <= 1,
      'ERROR',
      `Confidence must be between ${this.policy.minConfidence} and 1.`,
    );

    add(
      'DATA_QUALITY',
      context.dataQualityValid && context.dataQualityScore >= 80,
      'ERROR',
      `Market data quality is ${context.dataQualityValid ? 'valid' : 'invalid'} with score ${context.dataQualityScore}.`,
    );

    add(
      'DATA_FRESHNESS',
      context.dataAgeMinutes <= this.policy.maxDataAgeMinutes,
      'ERROR',
      `Source snapshot age ${context.dataAgeMinutes} minutes exceeds the ${this.policy.maxDataAgeMinutes}-minute limit.`,
    );

    add(
      'DUPLICATE_PROPOSAL',
      !context.duplicateExists,
      'ERROR',
      'A matching proposal already exists inside the duplicate-prevention window.',
    );

    const aligned =
      (input.side === 'LONG' && context.trendDirection === 'UP') ||
      (input.side === 'SHORT' && context.trendDirection === 'DOWN');

    add(
      'FRIDAY_TREND_VALIDATION',
      aligned,
      'ERROR',
      aligned
        ? `FRIDAY validation agrees with the ${input.side} direction.`
        : `FRIDAY validation does not agree with the ${input.side} direction (trend is ${context.trendDirection}).`,
    );

    add(
      'MARKET_HOURS',
      context.marketOpen || input.executionMode === 'PAPER',
      context.marketOpen ? 'INFO' : 'WARNING',
      context.marketOpen
        ? 'The Indian cash market is open.'
        : 'The Indian cash market is closed; paper validation is allowed, live execution is not.',
    );

    add(
      'LIVE_EXECUTION_GATE',
      input.executionMode !== 'LIVE',
      'ERROR',
      input.executionMode === 'LIVE'
        ? LIVE_EXECUTION_BLOCKED_REASON
        : 'PAPER mode selected. No broker order will be placed.',
    );

    const failedErrors = checks.filter(
      (check) => !check.passed && check.severity === 'ERROR',
    );
    const warnings = checks
      .filter((check) => !check.passed && check.severity !== 'ERROR')
      .map((check) => check.reason);

    const stopPercent =
      input.entryPrice > 0
        ? (stopDistance / input.entryPrice) * 100
        : 100;
    const mismatch = aligned ? 0 : 20;
    const riskScore = Math.min(
      100,
      Math.max(
        0,
        stopPercent * 4 +
          context.dataAgeMinutes * 1.5 +
          (1 - input.confidence) * 30 +
          mismatch,
      ),
    );
    const riskLevel =
      riskScore < 25
        ? 'LOW'
        : riskScore < 50
          ? 'MODERATE'
          : riskScore < 75
            ? 'HIGH'
            : 'EXTREME';

    return {
      status: failedErrors.length === 0 ? 'VALIDATED' : 'REJECTED',
      riskScore: Number(riskScore.toFixed(2)),
      riskLevel,
      checks,
      blockingReasons: failedErrors.map((check) => check.reason),
      warnings,
      maxLoss: Number(maxLoss.toFixed(2)),
      rewardRiskRatio: Number(rewardRiskRatio.toFixed(3)),
      executionMode: input.executionMode,
      executionEnabled: false,
      liveExecutionBlockedReason: LIVE_EXECUTION_BLOCKED_REASON,
      marketHours: {
        open: context.marketOpen,
        asOfIst: this.formatIst(new Date()),
      },
      validatedAt: new Date().toISOString(),
      policyVersion: 'TRADE-RISK-1.0',
    };
  }

  isMarketOpen(now: Date): boolean {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const get = (type: string) =>
      parts.find((part) => part.type === type)?.value ?? '';
    const weekday = get('weekday');
    const hour = Number(get('hour'));
    const minute = Number(get('minute'));

    if (weekday === 'Sat' || weekday === 'Sun') {
      return false;
    }

    const minutes = hour * 60 + minute;
    return minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30;
  }

  formatIst(date: Date): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'short',
      timeStyle: 'medium',
      hour12: false,
    }).format(date);
  }
}
