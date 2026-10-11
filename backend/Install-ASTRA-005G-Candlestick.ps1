$ErrorActionPreference = "Stop"

$backend = "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend"
Set-Location $backend

$dir = Join-Path $backend "src\market-intelligence\technical\candlestick"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

$types = @'
import { MarketCandle, MarketDataInterval, MarketSnapshot } from '../../domain/market.types';

export type CandleDirection = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export type CandlestickPattern =
  | 'DOJI'
  | 'HAMMER'
  | 'INVERTED_HAMMER'
  | 'SHOOTING_STAR'
  | 'HANGING_MAN'
  | 'MARUBOZU'
  | 'BULLISH_ENGULFING'
  | 'BEARISH_ENGULFING'
  | 'BULLISH_HARAMI'
  | 'BEARISH_HARAMI'
  | 'PIERCING'
  | 'DARK_CLOUD_COVER'
  | 'MORNING_STAR'
  | 'EVENING_STAR'
  | 'THREE_WHITE_SOLDIERS'
  | 'THREE_BLACK_CROWS';

export type CandlestickStrength = 'WEAK' | 'MODERATE' | 'STRONG';

export type CandlestickRelevance =
  | 'REVERSAL'
  | 'CONTINUATION'
  | 'INDECISION'
  | 'NEUTRAL';

export interface CandleAnatomy {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  range: number;
  body: number;
  bodyPercent: number;
  upperWick: number;
  lowerWick: number;
  direction: CandleDirection;
}

export interface CandlestickPatternDetection {
  pattern: CandlestickPattern;
  direction: CandleDirection;
  strength: CandlestickStrength;
  relevance: CandlestickRelevance;
  timestamp: string;
  evidence: string[];
  confidence: number;
}

export interface CandlestickIntelligenceResult {
  interval: MarketDataInterval;
  timestamp: string | null;
  anatomy: CandleAnatomy | null;
  patterns: CandlestickPatternDetection[];
  strongestPattern: CandlestickPatternDetection | null;
  direction: CandleDirection;
  strength: CandlestickStrength;
  relevance: CandlestickRelevance;
  evidence: string[];
  confidence: number;
  candleCount: number;
  status: 'ANALYZED' | 'INSUFFICIENT_DATA' | 'INVALID_DATA';
}

export interface CandlestickAnalysisInput {
  snapshot: MarketSnapshot;
  candleIndex?: number;
}

export type CandlestickCandle = MarketCandle;

'@
Set-Content -Path (Join-Path $dir "candlestick.types.ts") -Value $types -Encoding utf8

$service = @'
import { MarketCandle, MarketSnapshot } from '../../domain/market.types';
import {
  CandleAnatomy,
  CandleDirection,
  CandlestickAnalysisInput,
  CandlestickCandle,
  CandlestickIntelligenceResult,
  CandlestickPattern,
  CandlestickPatternDetection,
  CandlestickRelevance,
  CandlestickStrength,
} from './candlestick.types';

/**
 * 005G Candlestick Intelligence.
 *
 * This service detects common candlestick structures from the canonical
 * MarketSnapshot.candles contract. It describes pattern evidence only; it is
 * not a BUY/SELL decision engine.
 */
export class CandlestickService {
  analyze(snapshot: MarketSnapshot): CandlestickIntelligenceResult {
    return this.analyzeAt({ snapshot });
  }

  analyzeAt(input: CandlestickAnalysisInput): CandlestickIntelligenceResult {
    const { snapshot } = input;
    const candles = snapshot.candles ?? [];
    const index = input.candleIndex ?? candles.length - 1;

    if (candles.length === 0 || index < 0 || index >= candles.length) {
      return this.emptyResult(snapshot, 'INSUFFICIENT_DATA');
    }

    const candle = candles[index];
    if (!this.isValidCandle(candle)) {
      return this.emptyResult(snapshot, 'INVALID_DATA', candles[index]?.timestamp ?? null);
    }

    const anatomy = this.getAnatomy(candle);
    const patterns = this.detectPatterns(candles, index, anatomy);
    const strongestPattern = this.selectStrongest(patterns);
    const direction = strongestPattern?.direction ?? anatomy.direction;

    return {
      interval: snapshot.interval,
      timestamp: candle.timestamp,
      anatomy,
      patterns,
      strongestPattern,
      direction,
      strength: strongestPattern?.strength ?? 'WEAK',
      relevance: strongestPattern?.relevance ?? 'NEUTRAL',
      evidence: strongestPattern?.evidence ?? [
        `Candle direction: ${anatomy.direction}`,
        `Body: ${this.round(anatomy.body)}`,
        `Range: ${this.round(anatomy.range)}`,
        `Body percentage: ${this.round(anatomy.bodyPercent)}%`,
      ],
      confidence: strongestPattern?.confidence ?? 0,
      candleCount: candles.length,
      status: 'ANALYZED',
    };
  }

  getAnatomy(candle: CandlestickCandle): CandleAnatomy {
    const range = candle.high - candle.low;
    const body = Math.abs(candle.close - candle.open);
    const upperWick = candle.high - Math.max(candle.open, candle.close);
    const lowerWick = Math.min(candle.open, candle.close) - candle.low;
    const bodyPercent = range > 0 ? (body / range) * 100 : 0;

    return {
      timestamp: candle.timestamp,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      range: this.round(range),
      body: this.round(body),
      bodyPercent: this.round(bodyPercent),
      upperWick: this.round(upperWick),
      lowerWick: this.round(lowerWick),
      direction: this.getDirection(candle),
    };
  }

  private detectPatterns(
    candles: MarketCandle[],
    index: number,
    anatomy: CandleAnatomy,
  ): CandlestickPatternDetection[] {
    const current = candles[index];
    const previous = index >= 1 ? candles[index - 1] : undefined;
    const twoBack = index >= 2 ? candles[index - 2] : undefined;

    const detections: CandlestickPatternDetection[] = [];

    const single = this.detectContextualSingleCandle(
      candles,
      index,
      anatomy,
    );
    if (single) {
      detections.push(single);
    } else {
      const doji = this.detectDoji(current, anatomy);
      if (doji) detections.push(doji);
    }

    const marubozu = this.detectMarubozu(current, anatomy);
    if (marubozu) detections.push(marubozu);

    if (previous) {
      const engulfing = this.detectEngulfing(previous, current);
      if (engulfing) detections.push(engulfing);

      const harami = this.detectHarami(previous, current);
      if (harami) detections.push(harami);

      const piercing = this.detectPiercing(previous, current);
      if (piercing) detections.push(piercing);

      const darkCloud = this.detectDarkCloudCover(previous, current);
      if (darkCloud) detections.push(darkCloud);
    }

    if (twoBack && previous) {
      const morningStar = this.detectMorningStar(twoBack, previous, current);
      if (morningStar) detections.push(morningStar);

      const eveningStar = this.detectEveningStar(twoBack, previous, current);
      if (eveningStar) detections.push(eveningStar);
    }

    if (index >= 2) {
      const three = this.detectThreeCandleContinuation(candles, index);
      if (three) detections.push(three);
    }

    return detections;
  }

  private detectDoji(
    candle: MarketCandle,
    anatomy: CandleAnatomy,
  ): CandlestickPatternDetection | null {
    if (anatomy.range <= 0 || anatomy.bodyPercent > 10) return null;

    return this.createDetection(
      'DOJI',
      'NEUTRAL',
      'INDECISION',
      candle.timestamp,
      [
        `Body is ${this.round(anatomy.bodyPercent)}% of candle range`,
        `Upper wick: ${this.round(anatomy.upperWick)}`,
        `Lower wick: ${this.round(anatomy.lowerWick)}`,
      ],
      this.clamp(82 + (10 - anatomy.bodyPercent) * 1.5),
    );
  }

  private detectMarubozu(
    candle: MarketCandle,
    anatomy: CandleAnatomy,
  ): CandlestickPatternDetection | null {
    if (anatomy.range <= 0 || anatomy.bodyPercent < 80) return null;

    const wickRatio = (anatomy.upperWick + anatomy.lowerWick) / anatomy.range;
    if (wickRatio > 0.2) return null;

    return this.createDetection(
      'MARUBOZU',
      anatomy.direction,
      'CONTINUATION',
      candle.timestamp,
      [
        `Body is ${this.round(anatomy.bodyPercent)}% of candle range`,
        `Combined wick ratio: ${this.round(wickRatio * 100)}%`,
        `Candle direction: ${anatomy.direction}`,
      ],
      this.clamp(78 + (anatomy.bodyPercent - 80) * 0.6),
    );
  }

  private detectContextualSingleCandle(
    candles: MarketCandle[],
    index: number,
    anatomy: CandleAnatomy,
  ): CandlestickPatternDetection | null {
    const candle = candles[index];
    if (anatomy.range <= 0 || anatomy.bodyPercent > 45 || anatomy.body === 0) {
      return null;
    }

    const lowerRatio = anatomy.lowerWick / anatomy.body;
    const upperRatio = anatomy.upperWick / anatomy.body;
    const hasDowntrend = this.hasDowntrend(candles, index);
    const hasUptrend = this.hasUptrend(candles, index);

    if (lowerRatio >= 2 && upperRatio <= 1) {
      if (hasDowntrend) {
        return this.createDetection(
          'HAMMER',
          'BULLISH',
          'REVERSAL',
          candle.timestamp,
          [
            `Lower wick is ${this.round(lowerRatio)}x the body`,
            `Upper wick is ${this.round(upperRatio)}x the body`,
            'Preceded by a short-term downtrend',
          ],
          this.clamp(74 + (hasDowntrend ? 10 : 0)),
        );
      }

      if (hasUptrend) {
        return this.createDetection(
          'HANGING_MAN',
          anatomy.direction === 'BEARISH' ? 'BEARISH' : 'BULLISH',
          'REVERSAL',
          candle.timestamp,
          [
            `Lower wick is ${this.round(lowerRatio)}x the body`,
            `Upper wick is ${this.round(upperRatio)}x the body`,
            'Preceded by a short-term uptrend',
          ],
          84,
        );
      }
    }

    if (upperRatio >= 2 && lowerRatio <= 1) {
      if (hasDowntrend) {
        return this.createDetection(
          'INVERTED_HAMMER',
          'BULLISH',
          'REVERSAL',
          candle.timestamp,
          [
            `Upper wick is ${this.round(upperRatio)}x the body`,
            `Lower wick is ${this.round(lowerRatio)}x the body`,
            'Preceded by a short-term downtrend',
          ],
          84,
        );
      }

      if (hasUptrend) {
        return this.createDetection(
          'SHOOTING_STAR',
          'BEARISH',
          'REVERSAL',
          candle.timestamp,
          [
            `Upper wick is ${this.round(upperRatio)}x the body`,
            `Lower wick is ${this.round(lowerRatio)}x the body`,
            'Preceded by a short-term uptrend',
          ],
          84,
        );
      }
    }

    return null;
  }

  private detectEngulfing(
    previous: MarketCandle,
    current: MarketCandle,
  ): CandlestickPatternDetection | null {
    const previousDirection = this.getDirection(previous);
    const currentDirection = this.getDirection(current);
    const previousBody = Math.abs(previous.close - previous.open);
    const currentBody = Math.abs(current.close - current.open);

    if (previousBody === 0 || currentBody <= previousBody) return null;

    if (
      previousDirection === 'BEARISH' &&
      currentDirection === 'BULLISH' &&
      current.open <= previous.close &&
      current.close >= previous.open
    ) {
      return this.createDetection(
        'BULLISH_ENGULFING',
        'BULLISH',
        'REVERSAL',
        current.timestamp,
        [
          'Current bullish body fully engulfs the previous bearish body',
          `Current body ${this.round(currentBody)} > previous body ${this.round(previousBody)}`,
        ],
        this.clamp(82 + ((currentBody / previousBody) - 1) * 8),
      );
    }

    if (
      previousDirection === 'BULLISH' &&
      currentDirection === 'BEARISH' &&
      current.open >= previous.close &&
      current.close <= previous.open
    ) {
      return this.createDetection(
        'BEARISH_ENGULFING',
        'BEARISH',
        'REVERSAL',
        current.timestamp,
        [
          'Current bearish body fully engulfs the previous bullish body',
          `Current body ${this.round(currentBody)} > previous body ${this.round(previousBody)}`,
        ],
        this.clamp(82 + ((currentBody / previousBody) - 1) * 8),
      );
    }

    return null;
  }

  private detectHarami(
    previous: MarketCandle,
    current: MarketCandle,
  ): CandlestickPatternDetection | null {
    const previousDirection = this.getDirection(previous);
    const currentDirection = this.getDirection(current);
    const previousBody = Math.abs(previous.close - previous.open);
    const currentBody = Math.abs(current.close - current.open);

    if (previousBody === 0 || currentBody >= previousBody) return null;

    const contained =
      Math.max(current.open, current.close) <= Math.max(previous.open, previous.close) &&
      Math.min(current.open, current.close) >= Math.min(previous.open, previous.close);

    if (!contained) return null;

    if (previousDirection === 'BEARISH' && currentDirection === 'BULLISH') {
      return this.createDetection(
        'BULLISH_HARAMI',
        'BULLISH',
        'REVERSAL',
        current.timestamp,
        [
          'Small bullish body is contained inside the previous bearish body',
          `Current body is ${this.round((currentBody / previousBody) * 100)}% of previous body`,
        ],
        78,
      );
    }

    if (previousDirection === 'BULLISH' && currentDirection === 'BEARISH') {
      return this.createDetection(
        'BEARISH_HARAMI',
        'BEARISH',
        'REVERSAL',
        current.timestamp,
        [
          'Small bearish body is contained inside the previous bullish body',
          `Current body is ${this.round((currentBody / previousBody) * 100)}% of previous body`,
        ],
        78,
      );
    }

    return null;
  }

  private detectPiercing(
    previous: MarketCandle,
    current: MarketCandle,
  ): CandlestickPatternDetection | null {
    if (this.getDirection(previous) !== 'BEARISH' || this.getDirection(current) !== 'BULLISH') {
      return null;
    }

    const previousBodyMidpoint = (previous.open + previous.close) / 2;
    const qualifies =
      current.open <= previous.close &&
      current.close > previousBodyMidpoint &&
      current.close < previous.open;

    if (!qualifies) return null;

    return this.createDetection(
      'PIERCING',
      'BULLISH',
      'REVERSAL',
      current.timestamp,
      [
        'Current bullish candle opens at or below the previous bearish close',
        'Current close recovers above the previous body midpoint',
        'Current close remains below the previous open',
      ],
      81,
    );
  }

  private detectDarkCloudCover(
    previous: MarketCandle,
    current: MarketCandle,
  ): CandlestickPatternDetection | null {
    if (this.getDirection(previous) !== 'BULLISH' || this.getDirection(current) !== 'BEARISH') {
      return null;
    }

    const previousBodyMidpoint = (previous.open + previous.close) / 2;
    const qualifies =
      current.open >= previous.close &&
      current.close < previousBodyMidpoint &&
      current.close > previous.open;

    if (!qualifies) return null;

    return this.createDetection(
      'DARK_CLOUD_COVER',
      'BEARISH',
      'REVERSAL',
      current.timestamp,
      [
        'Current bearish candle opens at or above the previous bullish close',
        'Current close falls below the previous body midpoint',
        'Current close remains above the previous open',
      ],
      81,
    );
  }

  private detectMorningStar(
    first: MarketCandle,
    second: MarketCandle,
    third: MarketCandle,
  ): CandlestickPatternDetection | null {
    if (
      this.getDirection(first) !== 'BEARISH' ||
      this.getDirection(third) !== 'BULLISH'
    ) {
      return null;
    }

    const firstBody = Math.abs(first.close - first.open);
    const secondBody = Math.abs(second.close - second.open);
    const firstMidpoint = (first.open + first.close) / 2;

    if (
      firstBody === 0 ||
      secondBody > firstBody * 0.35 ||
      third.close <= firstMidpoint
    ) {
      return null;
    }

    return this.createDetection(
      'MORNING_STAR',
      'BULLISH',
      'REVERSAL',
      third.timestamp,
      [
        'First candle is bearish with a relatively large body',
        'Middle candle has a small body',
        'Third bullish candle closes above the first candle midpoint',
      ],
      88,
    );
  }

  private detectEveningStar(
    first: MarketCandle,
    second: MarketCandle,
    third: MarketCandle,
  ): CandlestickPatternDetection | null {
    if (
      this.getDirection(first) !== 'BULLISH' ||
      this.getDirection(third) !== 'BEARISH'
    ) {
      return null;
    }

    const firstBody = Math.abs(first.close - first.open);
    const secondBody = Math.abs(second.close - second.open);
    const firstMidpoint = (first.open + first.close) / 2;

    if (
      firstBody === 0 ||
      secondBody > firstBody * 0.35 ||
      third.close >= firstMidpoint
    ) {
      return null;
    }

    return this.createDetection(
      'EVENING_STAR',
      'BEARISH',
      'REVERSAL',
      third.timestamp,
      [
        'First candle is bullish with a relatively large body',
        'Middle candle has a small body',
        'Third bearish candle closes below the first candle midpoint',
      ],
      88,
    );
  }

  private detectThreeCandleContinuation(
    candles: MarketCandle[],
    index: number,
  ): CandlestickPatternDetection | null {
    const first = candles[index - 2];
    const second = candles[index - 1];
    const third = candles[index];

    const firstA = this.getAnatomy(first);
    const secondA = this.getAnatomy(second);
    const thirdA = this.getAnatomy(third);

    const bullish =
      firstA.direction === 'BULLISH' &&
      secondA.direction === 'BULLISH' &&
      thirdA.direction === 'BULLISH' &&
      second.close > first.close &&
      third.close > second.close &&
      firstA.bodyPercent >= 55 &&
      secondA.bodyPercent >= 55 &&
      thirdA.bodyPercent >= 55 &&
      firstA.upperWick <= firstA.body * 0.5 &&
      secondA.upperWick <= secondA.body * 0.5 &&
      thirdA.upperWick <= thirdA.body * 0.5;

    if (bullish) {
      return this.createDetection(
        'THREE_WHITE_SOLDIERS',
        'BULLISH',
        'CONTINUATION',
        third.timestamp,
        [
          'Three consecutive bullish candles',
          'Each close is higher than the preceding close',
          'All three candles have substantial bodies and controlled upper wicks',
        ],
        89,
      );
    }

    const bearish =
      firstA.direction === 'BEARISH' &&
      secondA.direction === 'BEARISH' &&
      thirdA.direction === 'BEARISH' &&
      second.close < first.close &&
      third.close < second.close &&
      firstA.bodyPercent >= 55 &&
      secondA.bodyPercent >= 55 &&
      thirdA.bodyPercent >= 55 &&
      firstA.lowerWick <= firstA.body * 0.5 &&
      secondA.lowerWick <= secondA.body * 0.5 &&
      thirdA.lowerWick <= thirdA.body * 0.5;

    if (bearish) {
      return this.createDetection(
        'THREE_BLACK_CROWS',
        'BEARISH',
        'CONTINUATION',
        third.timestamp,
        [
          'Three consecutive bearish candles',
          'Each close is lower than the preceding close',
          'All three candles have substantial bodies and controlled lower wicks',
        ],
        89,
      );
    }

    return null;
  }

  private createDetection(
    pattern: CandlestickPattern,
    direction: CandleDirection,
    relevance: CandlestickRelevance,
    timestamp: string,
    evidence: string[],
    confidence: number,
  ): CandlestickPatternDetection {
    return {
      pattern,
      direction,
      strength: this.getStrength(confidence),
      relevance,
      timestamp,
      evidence,
      confidence: this.round(this.clamp(confidence)),
    };
  }

  private selectStrongest(
    patterns: CandlestickPatternDetection[],
  ): CandlestickPatternDetection | null {
    if (patterns.length === 0) return null;

    return patterns.reduce((strongest, candidate) => {
      const strongestPriority = this.getPatternPriority(strongest.pattern);
      const candidatePriority = this.getPatternPriority(candidate.pattern);

      if (candidatePriority !== strongestPriority) {
        return candidatePriority > strongestPriority ? candidate : strongest;
      }

      return candidate.confidence > strongest.confidence ? candidate : strongest;
    });
  }

  private getPatternPriority(pattern: CandlestickPattern): number {
    if (
      pattern === 'MORNING_STAR' ||
      pattern === 'EVENING_STAR' ||
      pattern === 'THREE_WHITE_SOLDIERS' ||
      pattern === 'THREE_BLACK_CROWS'
    ) {
      return 3;
    }

    if (
      pattern === 'BULLISH_ENGULFING' ||
      pattern === 'BEARISH_ENGULFING' ||
      pattern === 'BULLISH_HARAMI' ||
      pattern === 'BEARISH_HARAMI' ||
      pattern === 'PIERCING' ||
      pattern === 'DARK_CLOUD_COVER'
    ) {
      return 2;
    }

    return 1;
  }

  private hasDowntrend(candles: MarketCandle[], index: number): boolean {
    if (index < 2) return false;
    return candles[index - 2].close > candles[index - 1].close;
  }

  private hasUptrend(candles: MarketCandle[], index: number): boolean {
    if (index < 2) return false;
    return candles[index - 2].close < candles[index - 1].close;
  }

  private getDirection(candle: MarketCandle): CandleDirection {
    if (candle.close > candle.open) return 'BULLISH';
    if (candle.close < candle.open) return 'BEARISH';
    return 'NEUTRAL';
  }

  private getStrength(confidence: number): CandlestickStrength {
    if (confidence >= 85) return 'STRONG';
    if (confidence >= 70) return 'MODERATE';
    return 'WEAK';
  }

  private isValidCandle(candle: MarketCandle | undefined): candle is MarketCandle {
    if (!candle) return false;

    const values = [candle.open, candle.high, candle.low, candle.close, candle.volume];
    if (values.some((value) => !Number.isFinite(value))) return false;
    if (candle.high < candle.low) return false;
    if (candle.high < Math.max(candle.open, candle.close)) return false;
    if (candle.low > Math.min(candle.open, candle.close)) return false;
    return true;
  }

  private emptyResult(
    snapshot: MarketSnapshot,
    status: 'INSUFFICIENT_DATA' | 'INVALID_DATA',
    timestamp: string | null = null,
  ): CandlestickIntelligenceResult {
    return {
      interval: snapshot.interval,
      timestamp,
      anatomy: null,
      patterns: [],
      strongestPattern: null,
      direction: 'NEUTRAL',
      strength: 'WEAK',
      relevance: 'NEUTRAL',
      evidence: [],
      confidence: 0,
      candleCount: snapshot.candles?.length ?? 0,
      status,
    };
  }

  private clamp(value: number, min = 0, max = 100): number {
    return Math.min(max, Math.max(min, value));
  }

  private round(value: number, decimals = 8): number {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
  }
}

'@
Set-Content -Path (Join-Path $dir "candlestick.service.ts") -Value $service -Encoding utf8

$test = @'
import { MarketCandle, MarketSnapshot } from '../../domain/market.types';
import { CandlestickService } from './candlestick.service';

const candle = (
  timestamp: string,
  open: number,
  high: number,
  low: number,
  close: number,
): MarketCandle => ({
  timestamp,
  open,
  high,
  low,
  close,
  volume: 1000,
});

const snapshot = (candles: MarketCandle[]): MarketSnapshot => ({
  instrument: {
    symbol: 'TEST',
    exchange: 'TEST',
    assetType: 'EQUITY',
    currency: 'INR',
  },
  interval: '5M',
  candles,
  source: 'TEST',
  fetchedAt: '2026-09-30T10:00:00.000Z',
  dataQuality: {
    valid: true,
    score: 100,
    issues: [],
  },
});

const ts = (index: number) =>
  new Date(Date.UTC(2026, 8, 30, 10, index, 0)).toISOString();

describe('CandlestickService - 005G', () => {
  let service: CandlestickService;

  beforeEach(() => {
    service = new CandlestickService();
  });

  it('calculates candle anatomy from the canonical MarketCandle', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 110, 95, 108)]),
    );

    expect(result.status).toBe('ANALYZED');
    expect(result.anatomy).toMatchObject({
      range: 15,
      body: 8,
      upperWick: 2,
      lowerWick: 5,
      direction: 'BULLISH',
    });
    expect(result.anatomy?.bodyPercent).toBeCloseTo(53.33333333, 6);
  });

  it('returns insufficient data for an empty snapshot', () => {
    const result = service.analyze(snapshot([]));

    expect(result.status).toBe('INSUFFICIENT_DATA');
    expect(result.confidence).toBe(0);
    expect(result.patterns).toEqual([]);
  });

  it('rejects an invalid OHLC candle', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 95, 90, 94)]),
    );

    expect(result.status).toBe('INVALID_DATA');
    expect(result.anatomy).toBeNull();
  });

  it('detects DOJI', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 110, 90, 100.5)]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('DOJI');
    expect(result.direction).toBe('NEUTRAL');
    expect(result.relevance).toBe('INDECISION');
  });

  it('detects MARUBOZU', () => {
    const result = service.analyze(
      snapshot([candle(ts(0), 100, 111, 99, 110.5)]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('MARUBOZU');
    expect(result.direction).toBe('BULLISH');
  });

  it('detects HAMMER after a short-term downtrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 108, 108),
        candle(ts(1), 108, 109, 104, 105),
        candle(ts(2), 100, 101.5, 90, 101),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('HAMMER');
  });

  it('detects INVERTED_HAMMER after a short-term downtrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 108, 108),
        candle(ts(1), 108, 109, 104, 105),
        candle(ts(2), 100, 115, 99, 101),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('INVERTED_HAMMER');
  });

  it('detects SHOOTING_STAR after a short-term uptrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 102, 99, 101),
        candle(ts(1), 101, 104, 100, 103),
        candle(ts(2), 110, 125, 109, 111),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('SHOOTING_STAR');
  });

  it('detects HANGING_MAN after a short-term uptrend', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 102, 99, 101),
        candle(ts(1), 101, 104, 100, 103),
        candle(ts(2), 110, 111.5, 95, 111),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('HANGING_MAN');
  });

  it('detects BULLISH_ENGULFING', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 105, 106, 98, 100),
        candle(ts(1), 99, 111, 98, 110),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BULLISH_ENGULFING');
    expect(result.direction).toBe('BULLISH');
  });

  it('detects BEARISH_ENGULFING', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 107, 99, 105),
        candle(ts(1), 106, 107, 94, 95),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BEARISH_ENGULFING');
    expect(result.direction).toBe('BEARISH');
  });

  it('detects BULLISH_HARAMI', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 98, 100),
        candle(ts(1), 102, 106, 101, 105),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BULLISH_HARAMI');
  });

  it('detects BEARISH_HARAMI', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 112, 98, 110),
        candle(ts(1), 108, 109, 103, 105),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('BEARISH_HARAMI');
  });

  it('detects PIERCING', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 111, 99, 100),
        candle(ts(1), 99, 106, 98, 106),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('PIERCING');
  });

  it('detects DARK_CLOUD_COVER', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 111, 99, 110),
        candle(ts(1), 111, 112, 104, 104.5),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('DARK_CLOUD_COVER');
  });

  it('detects MORNING_STAR', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 111, 98, 100),
        candle(ts(1), 98, 101, 96, 99),
        candle(ts(2), 100, 110, 99, 108),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('MORNING_STAR');
  });

  it('detects EVENING_STAR', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 112, 99, 110),
        candle(ts(1), 112, 114, 110, 113),
        candle(ts(2), 111, 112, 100, 102),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('EVENING_STAR');
  });

  it('detects THREE_WHITE_SOLDIERS', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 100, 106, 99, 105),
        candle(ts(1), 104, 111, 103, 110),
        candle(ts(2), 109, 116, 108, 115),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('THREE_WHITE_SOLDIERS');
  });

  it('detects THREE_BLACK_CROWS', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 111, 104, 105),
        candle(ts(1), 106, 107, 99, 100),
        candle(ts(2), 101, 102, 94, 95),
      ]),
    );

    expect(result.patterns.map((pattern) => pattern.pattern)).toContain('THREE_BLACK_CROWS');
  });

  it('supports analyzing a historical candle index', () => {
    const result = service.analyzeAt({
      snapshot: snapshot([
        candle(ts(0), 100, 101, 99, 100),
        candle(ts(1), 105, 112, 104, 111),
      ]),
      candleIndex: 0,
    });

    expect(result.timestamp).toBe(ts(0));
    expect(result.anatomy?.open).toBe(100);
  });

  it('selects the strongest detected pattern deterministically', () => {
    const result = service.analyze(
      snapshot([
        candle(ts(0), 110, 112, 98, 100),
        candle(ts(1), 102, 106, 101, 105),
        candle(ts(2), 104, 115, 103, 114),
      ]),
    );

    expect(result.strongestPattern).not.toBeNull();
    expect(result.confidence).toBe(result.strongestPattern?.confidence);
    expect(result.confidence).toBeGreaterThanOrEqual(0);
    expect(result.confidence).toBeLessThanOrEqual(100);
  });
});

'@
Set-Content -Path (Join-Path $dir "candlestick.service.spec.ts") -Value $test -Encoding utf8

Write-Host "`n===== 005G FILES CREATED =====" -ForegroundColor Green
Get-ChildItem $dir -File | Select-Object Name, Length

Write-Host "`n===== 005G TARGETED TEST =====" -ForegroundColor Cyan
npx jest "market-intelligence/technical/candlestick/candlestick.service.spec.ts" --runInBand
if ($LASTEXITCODE -ne 0) { throw "005G targeted Jest failed." }

Write-Host "`n===== TYPESCRIPT BUILD =====" -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw "ASTRA TypeScript build failed." }

Write-Host "`n===== 005G GREEN =====" -ForegroundColor Green
Write-Host "Candlestick Intelligence files, targeted tests, and full build passed." -ForegroundColor Green
