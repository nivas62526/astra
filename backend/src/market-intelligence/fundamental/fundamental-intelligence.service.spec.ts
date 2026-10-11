import { MarketSnapshot } from '../domain/market.types';
import { FundamentalFinancialData } from './fundamental-intelligence.types';
import { FundamentalIntelligenceService } from './fundamental-intelligence.service';

describe('FundamentalIntelligenceService', () => {
  const service = new FundamentalIntelligenceService();
  const snapshot: MarketSnapshot = {
    instrument: {
      symbol: 'TEST',
      exchange: 'NSE',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    source: 'market-test',
    fetchedAt: '2026-10-11T10:00:00.000Z',
    candles: [
      {
        timestamp: '2026-10-11T10:00:00.000Z',
        open: 49,
        high: 51,
        low: 48,
        close: 50,
        volume: 1_000,
      },
    ],
  };

  const completeData: FundamentalFinancialData = {
    source: 'financial-test',
    reportingPeriod: 'FY2026',
    currency: 'inr',
    revenue: 1_000,
    operatingIncome: 200,
    netIncome: 100,
    totalAssets: 500,
    totalEquity: 250,
    totalDebt: 125,
    currentAssets: 300,
    currentLiabilities: 150,
    sharesOutstanding: 10,
  };

  it('returns UNAVAILABLE without financial data', () => {
    const result = service.analyze(snapshot);

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.ratios).toEqual({
      netProfitMarginPercent: null,
      operatingMarginPercent: null,
      returnOnAssetsPercent: null,
      returnOnEquityPercent: null,
      debtToEquity: null,
      currentRatio: null,
      earningsPerShare: null,
      priceToEarnings: null,
      priceToBook: null,
    });
  });

  it('calculates every supported ratio from complete valid inputs', () => {
    const result = service.analyze(snapshot, completeData);

    expect(result.availability).toBe('AVAILABLE');
    expect(result.currency).toBe('INR');
    expect(result.ratios).toEqual({
      netProfitMarginPercent: 10,
      operatingMarginPercent: 20,
      returnOnAssetsPercent: 20,
      returnOnEquityPercent: 40,
      debtToEquity: 0.5,
      currentRatio: 2,
      earningsPerShare: 10,
      priceToEarnings: 5,
      priceToBook: 2,
    });
  });

  it('keeps margins unavailable when revenue is missing or zero', () => {
    const missingRevenue = service.analyze(snapshot, {
      ...completeData,
      revenue: undefined,
    });
    const zeroRevenue = service.analyze(snapshot, {
      ...completeData,
      revenue: 0,
    });

    expect(missingRevenue.ratios.netProfitMarginPercent).toBeNull();
    expect(missingRevenue.ratios.operatingMarginPercent).toBeNull();
    expect(zeroRevenue.ratios.netProfitMarginPercent).toBeNull();
    expect(zeroRevenue.ratios.operatingMarginPercent).toBeNull();
  });

  it('does not calculate equity-based ratios with zero equity', () => {
    const result = service.analyze(snapshot, {
      ...completeData,
      totalEquity: 0,
    });

    expect(result.ratios.returnOnEquityPercent).toBeNull();
    expect(result.ratios.debtToEquity).toBeNull();
    expect(result.ratios.priceToBook).toBeNull();
  });

  it('does not calculate P/E for negative EPS', () => {
    const result = service.analyze(snapshot, {
      ...completeData,
      netIncome: -100,
    });

    expect(result.ratios.earningsPerShare).toBe(-10);
    expect(result.ratios.priceToEarnings).toBeNull();
  });

  it('keeps share-count-dependent metrics unavailable without a positive share count', () => {
    const result = service.analyze(snapshot, {
      ...completeData,
      sharesOutstanding: undefined,
    });

    expect(result.ratios.earningsPerShare).toBeNull();
    expect(result.ratios.priceToEarnings).toBeNull();
    expect(result.ratios.priceToBook).toBeNull();
  });

  it('calculates independent metrics when financial data is partial', () => {
    const result = service.analyze(snapshot, {
      source: 'partial-source',
      netIncome: 100,
      totalAssets: 500,
    });

    expect(result.availability).toBe('PARTIAL');
    expect(result.ratios.returnOnAssetsPercent).toBe(20);
    expect(result.ratios.netProfitMarginPercent).toBeNull();
    expect(result.ratios.earningsPerShare).toBeNull();
  });

  it('does not leak NaN or infinity from invalid numeric inputs', () => {
    const result = service.analyze(snapshot, {
      ...completeData,
      revenue: Number.NaN,
      currentLiabilities: Number.POSITIVE_INFINITY,
      sharesOutstanding: 0,
    });

    expect(result.availability).toBe('PARTIAL');
    expect(result.ratios.netProfitMarginPercent).toBeNull();
    expect(result.ratios.currentRatio).toBeNull();
    expect(result.ratios.earningsPerShare).toBeNull();
    expect(
      Object.values(result.ratios).every(
        (value) => value === null || Number.isFinite(value),
      ),
    ).toBe(true);
  });
});
