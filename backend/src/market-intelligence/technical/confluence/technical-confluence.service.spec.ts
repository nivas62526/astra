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
