import { MarketSnapshot } from '../domain/market.types';

export interface FundamentalFinancialData {
  readonly source?: string;
  readonly reportingPeriod?: string;
  readonly currency?: string;
  readonly revenue?: number;
  readonly operatingIncome?: number;
  readonly netIncome?: number;
  readonly totalAssets?: number;
  readonly totalEquity?: number;
  readonly totalDebt?: number;
  readonly currentAssets?: number;
  readonly currentLiabilities?: number;
  readonly sharesOutstanding?: number;
}

export type FundamentalAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';

export interface FundamentalRatios {
  readonly netProfitMarginPercent: number | null;
  readonly operatingMarginPercent: number | null;
  readonly returnOnAssetsPercent: number | null;
  readonly returnOnEquityPercent: number | null;
  readonly debtToEquity: number | null;
  readonly currentRatio: number | null;
  readonly earningsPerShare: number | null;
  readonly priceToEarnings: number | null;
  readonly priceToBook: number | null;
}

export interface FundamentalIntelligenceResult {
  readonly version: 'FUNDAMENTAL-INTELLIGENCE-1.0';
  readonly analyzedAt: string;
  readonly availability: FundamentalAvailability;
  readonly instrument: MarketSnapshot['instrument'];
  readonly source: string | null;
  readonly reportingPeriod: string | null;
  readonly currency: string | null;
  readonly ratios: FundamentalRatios;
  readonly missingInputs: readonly string[];
  readonly notes: readonly string[];
}
