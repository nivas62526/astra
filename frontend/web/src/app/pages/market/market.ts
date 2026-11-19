import {
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { PageHeader } from '../../shared/components/page-header/page-header';
import {
  CreateTradeProposalRequest,
  CreateTradeProposalResponse,
  IntelligenceAnalysis,
  MarketDataQuality,
  MarketFeedStatus,
  MarketInstrumentsResponse,
  MarketInterval,
  MarketService,
  MarketSnapshot,
  MarketSnapshotResponse,
  ProposalExecutionMode,
  ProposalSide,
  TradeProposal,
  TradeRiskPolicy,
} from '../../core/services/market.service';

@Component({
  selector: 'app-market',
  standalone: true,
  imports: [PageHeader, FormsModule],
  templateUrl: './market.html',
  styleUrl: './market.css',
})
export class Market implements OnInit {
  private readonly marketService = inject(MarketService);

  readonly instruments = signal<MarketInstrumentsResponse | null>(null);
  readonly feedStatus = signal<MarketFeedStatus | null>(null);
  readonly snapshotResponse = signal<MarketSnapshotResponse | null>(null);
  readonly analysis = signal<IntelligenceAnalysis | null>(null);
  readonly policy = signal<TradeRiskPolicy | null>(null);
  readonly proposals = signal<TradeProposal[]>([]);
  readonly proposalResult = signal<CreateTradeProposalResponse | null>(null);

  readonly loadingSnapshot = signal(false);
  readonly loadingAnalysis = signal(false);
  readonly loadingProposal = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  selectedSymbol = 'NIFTY';
  selectedInterval: MarketInterval = '1D';
  proposalSide: ProposalSide = 'LONG';
  entryPrice = 0;
  stopPrice = 0;
  targetPrice = 0;
  quantity = 1;
  confidence = 0.65;
  rationale =
    'Deterministic paper proposal generated from the loaded synthetic snapshot for validation testing.';
  executionMode: ProposalExecutionMode = 'PAPER';

  readonly snapshot = computed<MarketSnapshot | null>(
    () => this.snapshotResponse()?.snapshot ?? null,
  );

  readonly quality = computed<MarketDataQuality | null>(
    () => this.snapshotResponse()?.quality ?? null,
  );

  readonly latestCandle = computed(() => {
    const candles = this.snapshot()?.candles ?? [];
    return candles.length > 0 ? candles[candles.length - 1] : null;
  });

  readonly previousCandle = computed(() => {
    const candles = this.snapshot()?.candles ?? [];
    return candles.length > 1 ? candles[candles.length - 2] : null;
  });

  readonly change = computed(() => {
    const latest = this.latestCandle();
    const previous = this.previousCandle();
    if (!latest || !previous || previous.close === 0) return null;
    const absolute = latest.close - previous.close;
    return {
      absolute,
      percent: (absolute / previous.close) * 100,
      direction: absolute >= 0 ? 'up' : 'down',
    };
  });

  readonly sessionHigh = computed(() => {
    const candles = this.snapshot()?.candles ?? [];
    return candles.length > 0
      ? Math.max(...candles.map((candle) => candle.high))
      : null;
  });

  readonly sessionLow = computed(() => {
    const candles = this.snapshot()?.candles ?? [];
    return candles.length > 0
      ? Math.min(...candles.map((candle) => candle.low))
      : null;
  });

  readonly chart = computed(() => {
    const candles = this.snapshot()?.candles ?? [];
    if (candles.length < 2) return null;

    const width = 640;
    const height = 180;
    const padding = 8;
    const closes = candles.map((candle) => candle.close);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = max - min || 1;

    const points = closes.map((close, index) => {
      const x =
        padding + (index / (closes.length - 1)) * (width - padding * 2);
      const y =
        height - padding - ((close - min) / span) * (height - padding * 2);
      return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
    });

    return {
      width,
      height,
      points,
      path: points.map((point) => `${point.x},${point.y}`).join(' '),
      area: `M ${points[0].x},${height} L ${points
        .map((point) => `${point.x},${point.y}`)
        .join(' L ')} L ${points[points.length - 1].x},${height} Z`,
    };
  });

  readonly stageSummary = computed(() => {
    const stages = this.analysis()?.stages ?? [];
    return {
      total: stages.length,
      success: stages.filter((stage) => stage.status === 'SUCCESS').length,
      degraded: stages.filter((stage) => stage.status === 'DEGRADED').length,
      failed: stages.filter((stage) => stage.status === 'FAILED').length,
    };
  });

  readonly confidenceClaims = computed(
    () => this.analysis()?.confidenceCalibration?.claims ?? [],
  );

  ngOnInit(): void {
    this.loadFeedStatus();
    this.loadInstruments();
    this.loadPolicy();
    this.loadProposals();
    this.loadSnapshot();
  }

  loadSnapshot(): void {
    this.loadingSnapshot.set(true);
    this.error.set(null);

    const instrument = this.selectedInstrument();

    this.marketService
      .getSnapshot({
        symbol: this.selectedSymbol,
        exchange: instrument?.exchange ?? 'NSE',
        assetType: instrument?.assetType ?? 'INDEX',
        currency: instrument?.currency ?? 'INR',
        interval: this.selectedInterval,
        limit: 120,
      })
      .subscribe({
        next: (response) => {
          this.snapshotResponse.set(response);
          this.loadingSnapshot.set(false);
          this.prefillProposal(response.snapshot);
        },
        error: (error: Error) => {
          this.error.set(error.message);
          this.loadingSnapshot.set(false);
        },
      });
  }

  runAnalysis(): void {
    const instrument = this.selectedInstrument();
    this.loadingAnalysis.set(true);
    this.error.set(null);
    this.notice.set(null);

    this.marketService
      .analyze({
        symbol: this.selectedSymbol,
        exchange: instrument?.exchange ?? 'NSE',
        assetType: instrument?.assetType ?? 'INDEX',
        currency: instrument?.currency ?? 'INR',
        interval: this.selectedInterval,
        limit: 120,
      })
      .subscribe({
        next: (response) => {
          this.analysis.set(response.result);
          this.loadingAnalysis.set(false);
          this.notice.set(
            `Analysis ${response.result.status.toLowerCase()} across ${response.result.stages.length} stages in ${response.result.latencyMs} ms (synthetic fixture input).`,
          );
        },
        error: (error: Error) => {
          this.error.set(error.message);
          this.loadingAnalysis.set(false);
        },
      });
  }

  submitProposal(): void {
    const snapshot = this.snapshot();
    if (!snapshot) {
      this.error.set('Load a market snapshot before submitting a proposal.');
      return;
    }

    const request: CreateTradeProposalRequest = {
      symbol: snapshot.instrument.symbol,
      exchange: snapshot.instrument.exchange,
      assetType: snapshot.instrument.assetType,
      currency: snapshot.instrument.currency,
      interval: this.selectedInterval,
      side: this.proposalSide,
      entryPrice: Number(this.entryPrice),
      stopPrice: Number(this.stopPrice),
      targetPrice: Number(this.targetPrice),
      quantity: Number(this.quantity),
      rationale: this.rationale,
      confidence: Number(this.confidence),
      sourceSnapshotAt: snapshot.fetchedAt,
      executionMode: this.executionMode,
    };

    this.loadingProposal.set(true);
    this.error.set(null);
    this.notice.set(null);

    this.marketService.createProposal(request).subscribe({
      next: (response) => {
        this.proposalResult.set(response);
        this.loadingProposal.set(false);
        this.loadProposals();
      },
      error: (error: Error) => {
        this.error.set(error.message);
        this.loadingProposal.set(false);
      },
    });
  }

  applySide(side: ProposalSide): void {
    this.proposalSide = side;
    this.prefillProposal(this.snapshot());
  }

  selectInstrument(symbol: string): void {
    this.selectedSymbol = symbol;
    this.loadSnapshot();
  }

  formatNumber(value: number | null | undefined, digits = 2): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return '—';
    }
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  }

  formatPercent(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return '—';
    }
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
  }

  formatTimestamp(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleString('en-IN', { hour12: false });
  }

  private selectedInstrument() {
    return this.instruments()?.instruments.find(
      (instrument) => instrument.symbol === this.selectedSymbol,
    );
  }

  private prefillProposal(snapshot: MarketSnapshot | null): void {
    if (!snapshot || snapshot.candles.length === 0) return;

    const candles = snapshot.candles;
    const latestClose = candles[candles.length - 1].close;
    const window = candles.slice(-Math.min(20, candles.length));
    const average =
      window.reduce((sum, candle) => sum + candle.close, 0) / window.length;
    const delta = average === 0 ? 0 : (latestClose - average) / average;

    this.proposalSide = delta < 0 ? 'SHORT' : 'LONG';
    this.entryPrice = Number(latestClose.toFixed(2));
    this.quantity = 1;
    this.confidence = 0.65;

    if (this.proposalSide === 'LONG') {
      this.stopPrice = Number((latestClose * 0.995).toFixed(2));
      this.targetPrice = Number((latestClose * 1.01).toFixed(2));
    } else {
      this.stopPrice = Number((latestClose * 1.005).toFixed(2));
      this.targetPrice = Number((latestClose * 0.99).toFixed(2));
    }
  }

  private loadFeedStatus(): void {
    this.marketService.getFeedStatus().subscribe({
      next: (status) => this.feedStatus.set(status),
      error: (error: Error) => this.error.set(error.message),
    });
  }

  private loadInstruments(): void {
    this.marketService.getInstruments().subscribe({
      next: (response) => {
        this.instruments.set(response);
        const instrument = response.instruments.find(
          (item) => item.symbol === this.selectedSymbol,
        );
        if (instrument) {
          this.selectedSymbol = instrument.symbol;
        }
      },
      error: (error: Error) => this.error.set(error.message),
    });
  }

  private loadPolicy(): void {
    this.marketService.getRiskPolicy().subscribe({
      next: (policy) => this.policy.set(policy),
      error: (error: Error) => this.error.set(error.message),
    });
  }

  private loadProposals(): void {
    this.marketService.listProposals().subscribe({
      next: (proposals) => this.proposals.set(proposals),
      error: (error: Error) => this.error.set(error.message),
    });
  }
}
