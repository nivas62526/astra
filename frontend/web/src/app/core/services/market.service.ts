import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { getAstraWebRuntimeConfig } from '../runtime-config';

export type MarketAssetType =
  | 'EQUITY'
  | 'INDEX'
  | 'ETF'
  | 'FUTURE'
  | 'OPTION'
  | 'CURRENCY'
  | 'COMMODITY'
  | 'CRYPTO';

export type MarketInterval = '1M' | '5M' | '15M' | '30M' | '1H' | '1D' | '1W';

export interface MarketInstrument {
  symbol: string;
  exchange: string;
  assetType: MarketAssetType | string;
  currency: string;
}

export interface MarketCandle {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketSnapshot {
  instrument: MarketInstrument;
  interval: string;
  candles: MarketCandle[];
  source: string;
  fetchedAt: string;
  dataQuality?: MarketDataQuality;
}

export interface MarketDataQuality {
  valid: boolean;
  score: number;
  issues: Array<{ code: string; severity?: string; message?: string }>;
}

export interface MarketInstrumentsResponse {
  dataSourceMode: 'SYNTHETIC_FIXTURE';
  liveFeedConfigured: boolean;
  provider: string;
  instruments: MarketInstrument[];
  intervals: string[];
  assetTypes: string[];
  limitation: string;
}

export interface MarketFeedStatus {
  dataSourceMode: 'SYNTHETIC_FIXTURE';
  liveFeedConfigured: boolean;
  registeredProviders: string[];
  provider: string;
  limitation: string;
}

export interface SnapshotQuery {
  symbol: string;
  exchange: string;
  assetType: string;
  currency?: string;
  interval: MarketInterval;
  limit?: number;
}

export interface MarketSnapshotResponse {
  snapshot: MarketSnapshot;
  quality: MarketDataQuality;
  dataSourceMode: 'SYNTHETIC_FIXTURE';
  liveFeedConfigured: boolean;
}

export interface AnalysisStage {
  stage: string;
  status: 'SUCCESS' | 'DEGRADED' | 'FAILED';
  latencyMs: number;
  message: string | null;
}

export interface IntelligenceAnalysis {
  contractVersion: string;
  orchestrationId: string;
  generatedAt: string;
  status: 'SUCCESS' | 'DEGRADED' | 'FAILED';
  instrument: MarketInstrument;
  interval: string;
  snapshot: MarketSnapshot | null;
  normalizedDataQuality: MarketDataQuality | null;
  marketRegime: {
    regime?: string;
    direction?: string;
    confidence?: number;
    [key: string]: unknown;
  } | null;
  riskIntelligence: {
    status?: string;
    overallLevel?: string;
    hardRiskFlags?: string[];
    blockingReasons?: string[];
    [key: string]: unknown;
  } | null;
  confidenceCalibration: {
    status?: string;
    calibrationStatus?: string;
    claims?: Array<{
      type: string;
      confidence: string;
      calibrationStatus: string;
    }>;
    [key: string]: unknown;
  } | null;
  explanation: {
    summary?: string;
    claims?: Array<{ type: string; text: string }>;
  } | null;
  marketReport: {
    status?: string;
    dataLimitations?: string[];
    hardRiskFlags?: string[];
  } | null;
  stages: AnalysisStage[];
  errors: string[];
  latencyMs: number;
}

export interface MarketAnalysisResponse {
  dataSourceMode: 'SYNTHETIC_FIXTURE';
  liveFeedConfigured: boolean;
  result: IntelligenceAnalysis;
}

export interface TradeRiskPolicy {
  version: string;
  maxRiskPerTradeInr: number;
  maxQuantity: number;
  minConfidence: number;
  minRewardRiskRatio: number;
  maxDataAgeMinutes: number;
  duplicateWindowMinutes: number;
  marketHoursIst: string;
  liveExecutionEnabled: boolean;
  liveExecutionBlockedReason: string;
}

export type ProposalSide = 'LONG' | 'SHORT';
export type ProposalExecutionMode = 'PAPER' | 'LIVE';

export interface CreateTradeProposalRequest {
  symbol: string;
  exchange: string;
  assetType: string;
  currency: string;
  interval: MarketInterval;
  side: ProposalSide;
  entryPrice: number;
  stopPrice: number;
  targetPrice: number;
  quantity: number;
  rationale: string;
  confidence: number;
  sourceSnapshotAt: string;
  executionMode: ProposalExecutionMode;
}

export interface RiskCheck {
  code: string;
  passed: boolean;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  reason: string;
}

export interface TradeRiskDecision {
  status: 'VALIDATED' | 'REJECTED';
  riskScore: number;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'EXTREME';
  checks: RiskCheck[];
  blockingReasons: string[];
  warnings: string[];
  maxLoss: number;
  rewardRiskRatio: number;
  executionMode: ProposalExecutionMode;
  executionEnabled: boolean;
  liveExecutionBlockedReason: string | null;
  validatedAt: string;
  policyVersion: string;
}

export interface TradeProposal {
  ueid: string;
  instrumentSymbol: string;
  exchange: string;
  side: ProposalSide;
  status: 'VALIDATED' | 'REJECTED';
  riskScore: number;
  riskLevel: string;
  entryPrice: string | number;
  stopPrice: string | number;
  targetPrice: string | number;
  quantity: number;
  createdAt: string;
}

export interface CreateTradeProposalResponse {
  proposal: TradeProposal;
  decision: TradeRiskDecision;
  marketValidation: {
    source: string;
    latestClose: number;
    trendDirection: 'UP' | 'DOWN' | 'FLAT';
    dataQuality: MarketDataQuality;
    dataAgeMinutes: number;
  };
  execution: {
    enabled: boolean;
    reason: string | null;
    broker: string;
    ordersPlaced: number;
  };
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

@Injectable({ providedIn: 'root' })
export class MarketService {
  private readonly http = inject(HttpClient);

  private get runtimeConfig() {
    return getAstraWebRuntimeConfig();
  }

  private get headers(): HttpHeaders {
    const { sessionToken, userUeid } = this.runtimeConfig;

    if (sessionToken) {
      return new HttpHeaders({ Authorization: `Bearer ${sessionToken}` });
    }

    if (userUeid) {
      return new HttpHeaders({ 'x-astra-user-ueid': userUeid });
    }

    throw new Error(
      'ASTRA web identity is not configured. Sign in or set userUeid in public/astra-runtime-config.js.',
    );
  }

  getInstruments(): Observable<MarketInstrumentsResponse> {
    return this.get<MarketInstrumentsResponse>('/market/instruments');
  }

  getFeedStatus(): Observable<MarketFeedStatus> {
    return this.get<MarketFeedStatus>('/market/feed-status');
  }

  getSnapshot(query: SnapshotQuery): Observable<MarketSnapshotResponse> {
    return this.get<MarketSnapshotResponse>('/market/snapshot', {
      symbol: query.symbol,
      exchange: query.exchange,
      assetType: query.assetType,
      currency: query.currency ?? 'INR',
      interval: query.interval,
      limit: String(query.limit ?? 120),
    });
  }

  analyze(query: SnapshotQuery): Observable<MarketAnalysisResponse> {
    return this.request<MarketAnalysisResponse>('POST', '/market/analyze', {
      symbol: query.symbol,
      exchange: query.exchange,
      assetType: query.assetType,
      currency: query.currency ?? 'INR',
      interval: query.interval,
      limit: query.limit ?? 120,
    });
  }

  getRiskPolicy(): Observable<TradeRiskPolicy> {
    return this.get<TradeRiskPolicy>('/market/risk-policy');
  }

  createProposal(
    request: CreateTradeProposalRequest,
  ): Observable<CreateTradeProposalResponse> {
    return this.request<CreateTradeProposalResponse>(
      'POST',
      '/market/proposals',
      request,
    );
  }

  listProposals(): Observable<TradeProposal[]> {
    return this.get<TradeProposal[]>('/market/proposals');
  }

  private get<T>(path: string, params?: Record<string, string>): Observable<T> {
    return this.request<T>('GET', path, undefined, params);
  }

  private request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    params?: Record<string, string>,
  ): Observable<T> {
    let headers: HttpHeaders;
    let baseUrl: string;

    try {
      headers = this.headers;
      baseUrl = this.runtimeConfig.apiBaseUrl;
    } catch (error) {
      return throwError(() => error);
    }

    const url = `${baseUrl}${path}`;
    const httpParams = params
      ? new HttpParams({ fromObject: params })
      : undefined;

    const request$ =
      method === 'GET'
        ? this.http.get<ApiEnvelope<T>>(url, {
            headers,
            params: httpParams,
          })
        : this.http.post<ApiEnvelope<T>>(url, body, { headers });

    return request$.pipe(
      map((response) => {
        if (!response.success) {
          throw new Error('ASTRA backend rejected the market request.');
        }
        return response.data;
      }),
      catchError((error) => {
        const message =
          error?.error?.message ??
          error?.message ??
          'Could not reach the ASTRA market API.';
        return throwError(() => new Error(message));
      }),
    );
  }
}
