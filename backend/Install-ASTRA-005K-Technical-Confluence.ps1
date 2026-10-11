$ErrorActionPreference = "Stop"

Set-Location "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend"

$dir = "src\market-intelligence\technical\confluence"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

@'
import { PriceTrendFeatures } from '../price/price-trend.types';
import { MomentumFeatures } from '../momentum/momentum.types';
import { VolatilityFeatures } from '../volatility/volatility.types';
import { VolumeFeatures } from '../volume/volume.types';
import { SupportResistanceFeatures } from '../support-resistance/support-resistance.types';
import { FibonacciIntelligenceResult } from '../fibonacci/intelligence/fibonacci-intelligence.types';
import { CandlestickIntelligenceResult } from '../candlestick/candlestick.types';
import { ChartPatternIntelligenceResult } from '../chart-pattern/chart-pattern.types';
import { MarketStructureResult } from '../market-structure/market-structure.types';
import { MultiTimeframeResult } from '../multi-timeframe/multi-timeframe.types';

export type TechnicalConfluenceDirection = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export type TechnicalConfluenceSource =
  | 'PRICE_TREND'
  | 'MOMENTUM'
  | 'VOLATILITY'
  | 'VOLUME'
  | 'SUPPORT_RESISTANCE'
  | 'FIBONACCI'
  | 'CANDLESTICK'
  | 'CHART_PATTERN'
  | 'MARKET_STRUCTURE'
  | 'MULTI_TIMEFRAME';

export type TechnicalConfluenceStrength = 'WEAK' | 'MODERATE' | 'STRONG';

export interface TechnicalConfluenceSignal {
  source: TechnicalConfluenceSource;
  direction: TechnicalConfluenceDirection;
  strength: number;
  confidence: number;
  weight: number;
  contribution: number;
  evidence: string[];
}

export interface TechnicalConfluenceConflict {
  bullishSources: TechnicalConfluenceSource[];
  bearishSources: TechnicalConfluenceSource[];
  severity: number;
  description: string;
}

export interface TechnicalConfluenceInput {
  priceTrend: PriceTrendFeatures;
  momentum: MomentumFeatures;
  volatility: VolatilityFeatures;
  volume: VolumeFeatures;
  supportResistance: SupportResistanceFeatures;
  fibonacci: FibonacciIntelligenceResult;
  candlestick: CandlestickIntelligenceResult;
  chartPattern: ChartPatternIntelligenceResult;
  marketStructure: MarketStructureResult;
  multiTimeframe: MultiTimeframeResult;
  currentPrice: number | null;
}

export interface TechnicalConfluenceResult {
  currentPrice: number | null;
  dominantDirection: TechnicalConfluenceDirection;
  strength: TechnicalConfluenceStrength;
  score: number;
  agreementScore: number;
  confidence: number;
  bullishSources: TechnicalConfluenceSource[];
  bearishSources: TechnicalConfluenceSource[];
  neutralSources: TechnicalConfluenceSource[];
  signals: TechnicalConfluenceSignal[];
  conflicts: TechnicalConfluenceConflict[];
  evidence: string[];
  status: 'ANALYZED' | 'INSUFFICIENT_DATA';
}
'@ | Set-Content "$dir\technical-confluence.types.ts" -Encoding utf8

@'
import { MomentumFeatures } from '../momentum/momentum.types';
import { VolatilityFeatures } from '../volatility/volatility.types';
import { VolumeFeatures } from '../volume/volume.types';
import { SupportResistanceFeatures } from '../support-resistance/support-resistance.types';
import { FibonacciIntelligenceResult } from '../fibonacci/intelligence/fibonacci-intelligence.types';
import { CandlestickIntelligenceResult } from '../candlestick/candlestick.types';
import { ChartPatternIntelligenceResult } from '../chart-pattern/chart-pattern.types';
import { MarketStructureResult } from '../market-structure/market-structure.types';
import { MultiTimeframeResult } from '../multi-timeframe/multi-timeframe.types';
import {
  TechnicalConfluenceConflict,
  TechnicalConfluenceDirection,
  TechnicalConfluenceInput,
  TechnicalConfluenceResult,
  TechnicalConfluenceSignal,
  TechnicalConfluenceSource,
  TechnicalConfluenceStrength,
} from './technical-confluence.types';

export class TechnicalConfluenceService {
  private readonly weights: Record<TechnicalConfluenceSource, number> = {
    PRICE_TREND: 0.9,
    MOMENTUM: 1.0,
    VOLATILITY: 0.45,
    VOLUME: 1.0,
    SUPPORT_RESISTANCE: 1.2,
    FIBONACCI: 1.1,
    CANDLESTICK: 0.75,
    CHART_PATTERN: 1.0,
    MARKET_STRUCTURE: 1.2,
    MULTI_TIMEFRAME: 1.35,
  };

  calculate(input: TechnicalConfluenceInput): TechnicalConfluenceResult {
    const signals = [
      this.buildPriceTrendSignal(input.currentPrice, input.priceTrend),
      this.buildMomentumSignal(input.momentum),
      this.buildVolatilitySignal(input.volatility),
      this.buildVolumeSignal(input.volume),
      this.buildSupportResistanceSignal(input.supportResistance),
      this.buildFibonacciSignal(input.fibonacci),
      this.buildCandlestickSignal(input.candlestick),
      this.buildChartPatternSignal(input.chartPattern),
      this.buildMarketStructureSignal(input.marketStructure),
      this.buildMultiTimeframeSignal(input.multiTimeframe),
    ];

    const bullishSources = signals
      .filter((signal) => signal.direction === 'BULLISH' && signal.contribution > 0)
      .map((signal) => signal.source);

    const bearishSources = signals
      .filter((signal) => signal.direction === 'BEARISH' && signal.contribution > 0)
      .map((signal) => signal.source);

    const neutralSources = signals
      .filter((signal) => signal.direction === 'NEUTRAL')
      .map((signal) => signal.source);

    const bullishScore = this.round(
      signals
        .filter((signal) => signal.direction === 'BULLISH')
        .reduce((sum, signal) => sum + signal.contribution, 0),
    );

    const bearishScore = this.round(
      signals
        .filter((signal) => signal.direction === 'BEARISH')
        .reduce((sum, signal) => sum + signal.contribution, 0),
    );

    const activeScore = bullishScore + bearishScore;
    const directionalDelta =
      activeScore === 0 ? 0 : ((bullishScore - bearishScore) / activeScore) * 100;

    const dominantDirection = this.resolveDirection(directionalDelta);
    const score = this.round(Math.abs(directionalDelta));

    const directionalSignals = signals.filter(
      (signal) => signal.direction !== 'NEUTRAL',
    );

    const agreementScore =
      directionalSignals.length === 0
        ? 0
        : this.round(
            (Math.max(bullishSources.length, bearishSources.length) /
              directionalSignals.length) *
              100,
          );

    const conflict = this.buildConflict(bullishSources, bearishSources);
    const confidence = this.calculateConfidence(
      signals,
      agreementScore,
      conflict,
      dominantDirection,
    );

    const evidence = this.buildEvidence(
      signals,
      dominantDirection,
      score,
      agreementScore,
      conflict,
    );

    return {
      currentPrice: input.currentPrice,
      dominantDirection,
      strength: this.resolveStrength(score),
      score,
      agreementScore,
      confidence,
      bullishSources,
      bearishSources,
      neutralSources,
      signals,
      conflicts: conflict ? [conflict] : [],
      evidence,
      status:
        directionalSignals.length === 0
          ? 'INSUFFICIENT_DATA'
          : 'ANALYZED',
    };
  }

  private buildPriceTrendSignal(
    currentPrice: number | null,
    features: TechnicalConfluenceInput['priceTrend'],
  ): TechnicalConfluenceSignal {
    const references = [
      ...Object.values(features.trend.sma),
      ...Object.values(features.trend.ema),
      ...Object.values(features.trend.wma),
      features.trend.vwap,
    ].filter((value): value is number => Number.isFinite(value));

    if (!Number.isFinite(currentPrice) || references.length === 0) {
      return this.signal(
        'PRICE_TREND',
        'NEUTRAL',
        0,
        0,
        ['Price/trend direction is unavailable from the supplied data.'],
      );
    }

    const above = references.filter((value) => currentPrice! > value).length;
    const below = references.filter((value) => currentPrice! < value).length;
    const total = above + below;

    if (total === 0) {
      return this.signal('PRICE_TREND', 'NEUTRAL', 0, 0, [
        'Current price is equal to all available trend references.',
      ]);
    }

    const direction =
      above === below ? 'NEUTRAL' : above > below ? 'BULLISH' : 'BEARISH';
    const agreement = Math.round((Math.max(above, below) / total) * 100);
    const strength = this.clamp(agreement - 50, 0, 100) * 2;
    const confidence = this.clamp((references.length / 4) * agreement);

    return this.signal('PRICE_TREND', direction, strength, confidence, [
      `${above} of ${total} available trend references are below price.`,
      `${below} of ${total} available trend references are above price.`,
    ]);
  }

  private buildMomentumSignal(
    features: MomentumFeatures,
  ): TechnicalConfluenceSignal {
    const votes: TechnicalConfluenceDirection[] = [];

    const addZone = (zone: string | null) => {
      if (zone === 'OVERSOLD') votes.push('BULLISH');
      if (zone === 'OVERBOUGHT') votes.push('BEARISH');
    };

    addZone(features.rsi.zone);
    addZone(features.stochastic.zone);
    addZone(features.williamsR.zone);
    addZone(features.cci.zone);

    if (features.rsi.direction) votes.push(features.rsi.direction);
    if (features.roc.direction) votes.push(features.roc.direction);
    if (features.momentum.direction) votes.push(features.momentum.direction);

    return this.voteSignal('MOMENTUM', votes, [
      'Momentum combines independent directional readings while keeping the entire momentum engine as one confluence source.',
    ]);
  }

  private buildVolatilitySignal(
    features: VolatilityFeatures,
  ): TechnicalConfluenceSignal {
    const zone = features.zone;
    const evidence = [
      zone ? `Volatility regime: ${zone}.` : 'Volatility regime unavailable.',
    ];

    if (features.atr.value !== null) {
      evidence.push(`ATR(${features.atr.period}) is ${features.atr.value}.`);
    }

    if (features.bollinger.bandwidth !== null) {
      evidence.push(
        `Bollinger bandwidth is ${features.bollinger.bandwidth}.`,
      );
    }

    return this.signal(
      'VOLATILITY',
      'NEUTRAL',
      zone === 'HIGH' ? 70 : zone === 'LOW' ? 30 : 50,
      zone ? 80 : 0,
      evidence,
    );
  }

  private buildVolumeSignal(
    features: VolumeFeatures,
  ): TechnicalConfluenceSignal {
    const votes: TechnicalConfluenceDirection[] = [];

    if (features.mfi.flow === 'ACCUMULATION') votes.push('BULLISH');
    if (features.mfi.flow === 'DISTRIBUTION') votes.push('BEARISH');
    if (features.cmf.flow === 'ACCUMULATION') votes.push('BULLISH');
    if (features.cmf.flow === 'DISTRIBUTION') votes.push('BEARISH');

    if (features.divergence.direction === 'BULLISH') votes.push('BULLISH');
    if (features.divergence.direction === 'BEARISH') votes.push('BEARISH');

    if (features.obv.direction === 'INCREASING') votes.push('BULLISH');
    if (features.obv.direction === 'DECREASING') votes.push('BEARISH');

    const signal = this.voteSignal('VOLUME', votes, [
      'Volume confluence uses flow, OBV direction and detected price-volume divergence.',
    ]);

    const relativeVolume = features.relativeVolume.value;
    if (relativeVolume !== null) {
      signal.evidence.push(
        `Relative volume(${features.relativeVolume.period}) is ${relativeVolume}.`,
      );
    }

    return signal;
  }

  private buildSupportResistanceSignal(
    features: SupportResistanceFeatures,
  ): TechnicalConfluenceSignal {
    const breakout = features.breakout;

    if (breakout.direction === 'BREAKOUT') {
      return this.signal('SUPPORT_RESISTANCE', 'BULLISH', 85, features.confidence, [
        `Confirmed breakout direction is bullish at ${breakout.level ?? 'n/a'}.`,
      ]);
    }

    if (breakout.direction === 'BREAKDOWN') {
      return this.signal('SUPPORT_RESISTANCE', 'BEARISH', 85, features.confidence, [
        `Confirmed breakdown direction is bearish at ${breakout.level ?? 'n/a'}.`,
      ]);
    }

    return this.signal(
      'SUPPORT_RESISTANCE',
      'NEUTRAL',
      0,
      features.confidence,
      [
        'No breakout or breakdown is currently reported by Support/Resistance.',
      ],
    );
  }

  private buildFibonacciSignal(
    features: FibonacciIntelligenceResult,
  ): TechnicalConfluenceSignal {
    const direction = this.mapDirection(features.directionalBias);
    const evidence = features.evidence
      .slice(0, 4)
      .map((item) => item.description);

    if (features.strongestLevel) {
      evidence.push(
        `Strongest Fibonacci level: ${features.strongestLevel.label} at ${features.strongestLevel.price}.`,
      );
    }

    return this.signal(
      'FIBONACCI',
      direction,
      this.clamp(features.confidence),
      this.clamp(features.confidence),
      evidence.length ? evidence : ['No Fibonacci directional evidence.'],
    );
  }

  private buildCandlestickSignal(
    features: CandlestickIntelligenceResult,
  ): TechnicalConfluenceSignal {
    const direction = this.mapDirection(features.direction);
    const strength =
      features.strength === 'STRONG'
        ? 100
        : features.strength === 'MODERATE'
          ? 65
          : 30;

    const evidence = [
      ...features.evidence.slice(0, 3),
      features.strongestPattern
        ? `${features.strongestPattern.pattern} (${features.strongestPattern.relevance}).`
        : 'No strongest candlestick pattern reported.',
    ];

    return this.signal(
      'CANDLESTICK',
      direction,
      direction === 'NEUTRAL' ? 0 : strength,
      features.confidence,
      evidence,
    );
  }

  private buildChartPatternSignal(
    features: ChartPatternIntelligenceResult,
  ): TechnicalConfluenceSignal {
    const direction = this.mapDirection(features.direction);
    const strength =
      features.strength === 'STRONG'
        ? 100
        : features.strength === 'MODERATE'
          ? 65
          : 30;

    return this.signal(
      'CHART_PATTERN',
      direction,
      direction === 'NEUTRAL' ? 0 : strength,
      features.confidence,
      features.strongestPattern
        ? features.strongestPattern.evidence.slice(0, 4)
        : ['No strongest chart pattern reported.'],
    );
  }

  private buildMarketStructureSignal(
    features: MarketStructureResult,
  ): TechnicalConfluenceSignal {
    const direction = this.mapDirection(
      features.bias === 'RANGE' || features.bias === 'TRANSITION'
        ? 'NEUTRAL'
        : features.bias,
    );

    const eventEvidence = features.latestEvent
      ? `${features.latestEvent.type} ${features.latestEvent.direction} at ${features.latestEvent.price}.`
      : 'No latest BOS/CHoCH event reported.';

    return this.signal(
      'MARKET_STRUCTURE',
      direction,
      direction === 'NEUTRAL' ? 0 : features.confidence,
      features.confidence,
      [eventEvidence, ...features.evidence.slice(0, 3)],
    );
  }

  private buildMultiTimeframeSignal(
    features: MultiTimeframeResult,
  ): TechnicalConfluenceSignal {
    const direction = this.mapDirection(features.confluence.dominantTrend);
    const strength = this.clamp(features.confluence.weightedAgreementScore);
    const confidence = this.clamp(
      Math.max(
        features.confluence.weightedAgreementScore,
        features.confluence.agreementScore,
      ),
    );

    return this.signal(
      'MULTI_TIMEFRAME',
      direction,
      direction === 'NEUTRAL' ? 0 : strength,
      confidence,
      [
        `MTF state: ${features.confluence.state}.`,
        `Weighted agreement: ${features.confluence.weightedAgreementScore}.`,
        `Agreement: ${features.confluence.agreementScore}.`,
      ],
    );
  }

  private voteSignal(
    source: TechnicalConfluenceSource,
    votes: TechnicalConfluenceDirection[],
    evidence: string[],
  ): TechnicalConfluenceSignal {
    if (votes.length === 0) {
      return this.signal(source, 'NEUTRAL', 0, 0, evidence);
    }

    const bullish = votes.filter((vote) => vote === 'BULLISH').length;
    const bearish = votes.filter((vote) => vote === 'BEARISH').length;
    const directional = bullish + bearish;

    if (directional === 0 || bullish === bearish) {
      return this.signal(source, 'NEUTRAL', 0, 50, [
        ...evidence,
        `Directional votes: bullish=${bullish}, bearish=${bearish}.`,
      ]);
    }

    const direction = bullish > bearish ? 'BULLISH' : 'BEARISH';
    const agreement = (Math.max(bullish, bearish) / directional) * 100;

    return this.signal(source, direction, agreement, agreement, [
      ...evidence,
      `Directional votes: bullish=${bullish}, bearish=${bearish}.`,
    ]);
  }

  private signal(
    source: TechnicalConfluenceSource,
    direction: TechnicalConfluenceDirection,
    strength: number,
    confidence: number,
    evidence: string[],
  ): TechnicalConfluenceSignal {
    const weight = this.weights[source];
    const safeStrength = this.clamp(strength);
    const safeConfidence = this.clamp(confidence);

    return {
      source,
      direction,
      strength: this.round(safeStrength),
      confidence: this.round(safeConfidence),
      weight,
      contribution:
        direction === 'NEUTRAL'
          ? 0
          : this.round(
              weight *
                (safeStrength / 100) *
                (safeConfidence / 100),
            ),
      evidence,
    };
  }

  private buildConflict(
    bullishSources: TechnicalConfluenceSource[],
    bearishSources: TechnicalConfluenceSource[],
  ): TechnicalConfluenceConflict | null {
    if (!bullishSources.length || !bearishSources.length) {
      return null;
    }

    const total = bullishSources.length + bearishSources.length;
    const minority = Math.min(
      bullishSources.length,
      bearishSources.length,
    );

    return {
      bullishSources: [...bullishSources],
      bearishSources: [...bearishSources],
      severity: this.round((minority / total) * 100),
      description:
        'Directional technical sources disagree; downstream decision layers should treat this as a conflict rather than a clean directional signal.',
    };
  }

  private calculateConfidence(
    signals: TechnicalConfluenceSignal[],
    agreementScore: number,
    conflict: TechnicalConfluenceConflict | null,
    direction: TechnicalConfluenceDirection,
  ): number {
    const active = signals.filter(
      (signal) => signal.direction !== 'NEUTRAL',
    );

    if (!active.length || direction === 'NEUTRAL') {
      return 0;
    }

    const weightedConfidence =
      active.reduce(
        (sum, signal) => sum + signal.confidence * signal.weight,
        0,
      ) /
      active.reduce((sum, signal) => sum + signal.weight, 0);

    const coverage = this.clamp((active.length / signals.length) * 100);
    const conflictPenalty = conflict ? conflict.severity * 0.35 : 0;

    return this.round(
      this.clamp(
        weightedConfidence * 0.55 +
          agreementScore * 0.3 +
          coverage * 0.15 -
          conflictPenalty,
      ),
    );
  }

  private buildEvidence(
    signals: TechnicalConfluenceSignal[],
    direction: TechnicalConfluenceDirection,
    score: number,
    agreementScore: number,
    conflict: TechnicalConfluenceConflict | null,
  ): string[] {
    const evidence = [
      `Dominant technical direction: ${direction}.`,
      `Directional confluence score: ${score}.`,
      `Source agreement score: ${agreementScore}.`,
    ];

    const strongest = [...signals]
      .filter((signal) => signal.direction !== 'NEUTRAL')
      .sort((a, b) => b.contribution - a.contribution)
      .slice(0, 4);

    for (const signal of strongest) {
      evidence.push(
        `${signal.source}: ${signal.direction}, strength=${signal.strength}, confidence=${signal.confidence}, contribution=${signal.contribution}.`,
      );
    }

    if (conflict) {
      evidence.push(
        `Conflict detected between ${conflict.bullishSources.join(', ') || 'none'} and ${conflict.bearishSources.join(', ') || 'none'}.`,
      );
    }

    return evidence;
  }

  private resolveDirection(delta: number): TechnicalConfluenceDirection {
    if (delta > 5) return 'BULLISH';
    if (delta < -5) return 'BEARISH';
    return 'NEUTRAL';
  }

  private resolveStrength(score: number): TechnicalConfluenceStrength {
    if (score >= 70) return 'STRONG';
    if (score >= 40) return 'MODERATE';
    return 'WEAK';
  }

  private mapDirection(
    value: string | undefined,
  ): TechnicalConfluenceDirection {
    if (value === 'BULLISH') return 'BULLISH';
    if (value === 'BEARISH') return 'BEARISH';
    return 'NEUTRAL';
  }

  private clamp(value: number, min = 0, max = 100): number {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
  }

  private round(value: number, decimals = 8): number {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
  }
}
'@ | Set-Content "$dir\technical-confluence.service.ts" -Encoding utf8

@'
import { TechnicalConfluenceService } from './technical-confluence.service';
import { TechnicalConfluenceInput } from './technical-confluence.types';

describe('TechnicalConfluenceService - 005K', () => {
  const service = new TechnicalConfluenceService();

  const baseInput = (): TechnicalConfluenceInput => ({
    currentPrice: 100,
    priceTrend: {
      returns: { absoluteChange: 1, percentageChange: 1, logReturn: 0.01 },
      trend: {
        sma: { 20: 95, 50: 96 },
        ema: { 20: 97 },
        wma: { 20: 98 },
        vwap: 99,
      },
    },
    momentum: {
      rsi: { period: 14, value: 65, zone: 'NEUTRAL', direction: 'BULLISH' },
      stochastic: { kPeriod: 14, dPeriod: 3, k: 70, d: 65, zone: 'NEUTRAL' },
      williamsR: { period: 14, value: -35, zone: 'NEUTRAL' },
      roc: { period: 12, value: 3, direction: 'BULLISH' },
      cci: { period: 20, value: 120, zone: 'OVERBOUGHT' },
      momentum: { period: 10, value: 4, direction: 'BULLISH' },
    },
    volatility: {
      zone: 'NORMAL',
      atr: { period: 14, value: 2, trueRange: 2.1 },
      bollinger: {
        period: 20,
        standardDeviations: 2,
        middle: 99,
        upper: 103,
        lower: 95,
        percentB: 0.75,
        bandwidth: 8,
      },
      historical: { period: 20, value: 18, annualized: true },
    },
    volume: {
      volumeSma: { period: 20, value: 1000 },
      relativeVolume: { period: 20, value: 1.4, direction: 'INCREASING' },
      obv: { value: 12000, direction: 'INCREASING' },
      mfi: { period: 14, value: 65, flow: 'ACCUMULATION' },
      cmf: { period: 20, value: 0.2, flow: 'ACCUMULATION' },
      divergence: { detected: false, direction: 'NONE', strength: 0 },
    },
    supportResistance: {
      interval: '1H',
      currentPrice: 100,
      levels: [],
      supportLevels: [],
      resistanceLevels: [],
      zones: [],
      pivots: null,
      breakout: {
        direction: 'BREAKOUT',
        level: 99,
        percentageBeyondLevel: 1,
        confirmed: true,
      },
      strongestSupport: null,
      strongestResistance: null,
      confidence: 90,
    },
    fibonacci: {
      currentPrice: 100,
      swing: {} as any,
      retracement: {} as any,
      extension: {} as any,
      projection: {} as any,
      zones: {} as any,
      confluence: {} as any,
      mtf: {} as any,
      directionalBias: 'BULLISH',
      strongestLevel: null,
      strongestZone: null,
      strongestConfluence: null,
      strongestMtfAlignment: null,
      nearestZone: null,
      nearestConfluence: null,
      nearestMtfAlignment: null,
      currentPriceInteraction: null,
      evidence: [],
      componentConfidence: {
        swing: 80,
        retracement: 80,
        extension: 80,
        projection: 80,
        zones: 80,
        confluence: 80,
        mtf: 80,
      },
      confidence: 85,
    },
    candlestick: {
      interval: '1H',
      timestamp: null,
      anatomy: null,
      patterns: [],
      strongestPattern: null,
      direction: 'BULLISH',
      strength: 'STRONG',
      relevance: 'CONTINUATION',
      evidence: ['Bullish candle evidence.'],
      confidence: 80,
      candleCount: 50,
      status: 'ANALYZED',
    },
    chartPattern: {
      interval: '1H',
      timestamp: null,
      patterns: [],
      strongestPattern: null,
      direction: 'BULLISH',
      strength: 'STRONG',
      confidence: 80,
      candleCount: 50,
      status: 'ANALYZED',
    },
    marketStructure: {
      interval: '1H',
      timestamp: null,
      status: 'ANALYZED',
      bias: 'BULLISH',
      swingPoints: [],
      higherHighs: [],
      higherLows: [],
      lowerHighs: [],
      lowerLows: [],
      latestEvent: null,
      events: [],
      confidence: 85,
      evidence: ['Higher-high / higher-low structure.'],
    },
    multiTimeframe: {
      intervals: ['15M', '1H'],
      analyses: [],
      alignment: [],
      confluence: {
        state: 'ALIGNED',
        dominantTrend: 'BULLISH',
        agreementScore: 100,
        weightedAgreementScore: 90,
        bullishTimeframes: ['15M', '1H'],
        bearishTimeframes: [],
        neutralTimeframes: [],
        conflicts: [],
      },
    },
  });

  it('produces strong bullish confluence from aligned engines', () => {
    const result = service.calculate(baseInput());

    expect(result.status).toBe('ANALYZED');
    expect(result.dominantDirection).toBe('BULLISH');
    expect(result.strength).toBe('STRONG');
    expect(result.bullishSources.length).toBeGreaterThan(5);
    expect(result.conflicts).toHaveLength(0);
    expect(result.confidence).toBeGreaterThan(70);
  });

  it('detects cross-engine directional conflict', () => {
    const input = baseInput();
    input.marketStructure.bias = 'BEARISH';
    input.marketStructure.confidence = 90;
    input.multiTimeframe.confluence.dominantTrend = 'BEARISH';
    input.multiTimeframe.confluence.weightedAgreementScore = 90;
    input.multiTimeframe.confluence.agreementScore = 90;

    const result = service.calculate(input);

    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].bullishSources.length).toBeGreaterThan(0);
    expect(result.conflicts[0].bearishSources.length).toBeGreaterThan(0);
    expect(result.evidence.some((item) => item.includes('Conflict detected'))).toBe(true);
  });

  it('does not treat volatility alone as directional evidence', () => {
    const input = baseInput();
    input.priceTrend.trend = { sma: {}, ema: {}, wma: {}, vwap: null };
    input.momentum = {
      rsi: { period: 14, value: null, zone: null, direction: null },
      stochastic: { kPeriod: 14, dPeriod: 3, k: null, d: null, zone: null },
      williamsR: { period: 14, value: null, zone: null },
      roc: { period: 12, value: null, direction: null },
      cci: { period: 20, value: null, zone: null },
      momentum: { period: 10, value: null, direction: null },
    };
    input.volume = {
      volumeSma: { period: 20, value: null },
      relativeVolume: { period: 20, value: null, direction: null },
      obv: { value: null, direction: null },
      mfi: { period: 14, value: null, flow: null },
      cmf: { period: 20, value: null, flow: null },
      divergence: { detected: false, direction: 'NONE', strength: 0 },
    };
    input.supportResistance.breakout.direction = 'NONE';
    input.fibonacci.directionalBias = 'NEUTRAL';
    input.fibonacci.confidence = 0;
    input.candlestick.direction = 'NEUTRAL';
    input.candlestick.confidence = 0;
    input.chartPattern.direction = 'NEUTRAL';
    input.chartPattern.confidence = 0;
    input.marketStructure.bias = 'RANGE';
    input.marketStructure.confidence = 0;
    input.multiTimeframe.confluence.dominantTrend = 'NEUTRAL';
    input.multiTimeframe.confluence.agreementScore = 0;
    input.multiTimeframe.confluence.weightedAgreementScore = 0;

    const result = service.calculate(input);

    expect(result.status).toBe('INSUFFICIENT_DATA');
    expect(result.dominantDirection).toBe('NEUTRAL');
    expect(result.score).toBe(0);
    expect(result.confidence).toBe(0);
  });

  it('keeps all public scores bounded and deterministic', () => {
    const input = baseInput();
    const first = service.calculate(input);
    const second = service.calculate(input);

    expect(first).toEqual(second);
    expect(first.score).toBeGreaterThanOrEqual(0);
    expect(first.score).toBeLessThanOrEqual(100);
    expect(first.agreementScore).toBeGreaterThanOrEqual(0);
    expect(first.agreementScore).toBeLessThanOrEqual(100);
    expect(first.confidence).toBeGreaterThanOrEqual(0);
    expect(first.confidence).toBeLessThanOrEqual(100);

    for (const signal of first.signals) {
      expect(signal.strength).toBeGreaterThanOrEqual(0);
      expect(signal.strength).toBeLessThanOrEqual(100);
      expect(signal.confidence).toBeGreaterThanOrEqual(0);
      expect(signal.confidence).toBeLessThanOrEqual(100);
      expect(signal.contribution).toBeGreaterThanOrEqual(0);
    }
  });

  it('does not expose a BUY or SELL decision', () => {
    const result = service.calculate(baseInput());

    expect(result).not.toHaveProperty('decision');
    expect(result).not.toHaveProperty('recommendation');
    expect(result).not.toHaveProperty('action');
  });
});
'@ | Set-Content "$dir\technical-confluence.service.spec.ts" -Encoding utf8

Write-Host ""
Write-Host "005K files created:" -ForegroundColor Green
Write-Host "  $dir\technical-confluence.types.ts"
Write-Host "  $dir\technical-confluence.service.ts"
Write-Host "  $dir\technical-confluence.service.spec.ts"
Write-Host ""
Write-Host "Now run the targeted test and build." -ForegroundColor Cyan
