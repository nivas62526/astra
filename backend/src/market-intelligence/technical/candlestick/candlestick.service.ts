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

