import { Injectable } from '@nestjs/common';
import { MarketSnapshot } from '../domain/market.types';
import {
  FundamentalFinancialData,
  FundamentalIntelligenceResult,
  FundamentalRatios,
} from './fundamental-intelligence.types';

const INPUT_FIELDS = [
  'revenue',
  'operatingIncome',
  'netIncome',
  'totalAssets',
  'totalEquity',
  'totalDebt',
  'currentAssets',
  'currentLiabilities',
  'sharesOutstanding',
] as const;

function ratio(numerator?: number, denominator?: number): number | null {
  if (
    numerator === undefined ||
    denominator === undefined ||
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator === 0
  ) {
    return null;
  }

  return Number((numerator / denominator).toFixed(6));
}

function percentage(numerator?: number, denominator?: number): number | null {
  const value = ratio(numerator, denominator);
  return value === null ? null : Number((value * 100).toFixed(4));
}

function isNonNegative(value?: number): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function isPositive(value?: number): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

@Injectable()
export class FundamentalIntelligenceService {
  analyze(
    snapshot: MarketSnapshot,
    financialData?: FundamentalFinancialData,
  ): FundamentalIntelligenceResult {
    if (!financialData) {
      return {
        version: 'FUNDAMENTAL-INTELLIGENCE-1.0',
        analyzedAt: new Date().toISOString(),
        availability: 'UNAVAILABLE',
        instrument: snapshot.instrument,
        source: null,
        reportingPeriod: null,
        currency: null,
        ratios: this.emptyRatios(),
        missingInputs: [...INPUT_FIELDS],
        notes: [
          'Financial data was not supplied. No fundamental ratios were fabricated.',
        ],
      };
    }

    const missingInputs = INPUT_FIELDS.filter((field) => {
      const value = financialData[field];
      return value === undefined || !Number.isFinite(value);
    });
    const invalidInputs = [
      ...(isPositive(financialData.sharesOutstanding) ||
      financialData.sharesOutstanding === undefined ||
      !Number.isFinite(financialData.sharesOutstanding)
        ? []
        : ['sharesOutstanding']),
      ...(isNonNegative(financialData.totalAssets) ||
      financialData.totalAssets === undefined ||
      !Number.isFinite(financialData.totalAssets)
        ? []
        : ['totalAssets']),
      ...(isNonNegative(financialData.totalDebt) ||
      financialData.totalDebt === undefined ||
      !Number.isFinite(financialData.totalDebt)
        ? []
        : ['totalDebt']),
      ...(isNonNegative(financialData.currentAssets) ||
      financialData.currentAssets === undefined ||
      !Number.isFinite(financialData.currentAssets)
        ? []
        : ['currentAssets']),
      ...(isNonNegative(financialData.currentLiabilities) ||
      financialData.currentLiabilities === undefined ||
      !Number.isFinite(financialData.currentLiabilities)
        ? []
        : ['currentLiabilities']),
    ];

    const latestClose = snapshot.candles[snapshot.candles.length - 1]?.close;
    const validClose =
      Number.isFinite(latestClose) && latestClose > 0 ? latestClose : undefined;
    const eps = isPositive(financialData.sharesOutstanding)
      ? ratio(financialData.netIncome, financialData.sharesOutstanding)
      : null;
    const marketCap =
      validClose !== undefined && isPositive(financialData.sharesOutstanding)
        ? validClose * financialData.sharesOutstanding
        : undefined;

    const ratios: FundamentalRatios = {
      netProfitMarginPercent: percentage(
        financialData.netIncome,
        financialData.revenue,
      ),
      operatingMarginPercent: percentage(
        financialData.operatingIncome,
        financialData.revenue,
      ),
      returnOnAssetsPercent: isPositive(financialData.totalAssets)
        ? percentage(financialData.netIncome, financialData.totalAssets)
        : null,
      returnOnEquityPercent: percentage(
        financialData.netIncome,
        financialData.totalEquity,
      ),
      debtToEquity: isNonNegative(financialData.totalDebt)
        ? ratio(financialData.totalDebt, financialData.totalEquity)
        : null,
      currentRatio:
        isNonNegative(financialData.currentAssets) &&
        isPositive(financialData.currentLiabilities)
          ? ratio(financialData.currentAssets, financialData.currentLiabilities)
          : null,
      earningsPerShare: eps,
      priceToEarnings: eps !== null && eps > 0 ? ratio(validClose, eps) : null,
      priceToBook: isPositive(financialData.totalEquity)
        ? ratio(marketCap, financialData.totalEquity)
        : null,
    };

    const notes: string[] = [];
    if (missingInputs.length > 0) {
      notes.push(
        'Some financial inputs are missing; dependent ratios are null.',
      );
    }
    if (invalidInputs.length > 0) {
      notes.push(
        `Invalid financial inputs were ignored: ${invalidInputs.join(', ')}.`,
      );
    }
    if (financialData.totalEquity === 0) {
      notes.push('Equity is zero; equity-based ratios are unavailable.');
    }
    if (eps !== null && eps <= 0) {
      notes.push(
        'P/E is unavailable because earnings per share are not positive.',
      );
    }
    if (validClose === undefined) {
      notes.push(
        'Valuation ratios requiring a positive latest close are unavailable.',
      );
    }

    return {
      version: 'FUNDAMENTAL-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability:
        missingInputs.length === 0 && invalidInputs.length === 0
          ? 'AVAILABLE'
          : 'PARTIAL',
      instrument: snapshot.instrument,
      source: financialData.source?.trim() || null,
      reportingPeriod: financialData.reportingPeriod?.trim() || null,
      currency: financialData.currency?.trim().toUpperCase() || null,
      ratios,
      missingInputs,
      notes,
    };
  }

  private emptyRatios(): FundamentalRatios {
    return {
      netProfitMarginPercent: null,
      operatingMarginPercent: null,
      returnOnAssetsPercent: null,
      returnOnEquityPercent: null,
      debtToEquity: null,
      currentRatio: null,
      earningsPerShare: null,
      priceToEarnings: null,
      priceToBook: null,
    };
  }
}
