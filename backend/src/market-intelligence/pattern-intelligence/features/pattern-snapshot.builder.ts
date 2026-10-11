import { Injectable } from '@nestjs/common';

import {
  PatternFeatureAvailability,
  PatternFeatureVector,
  PatternMarketState,
  PatternObservation,
  PatternObservationQuality,
  PatternSemanticFingerprint,
} from './pattern-feature.types';

import {
  PATTERN_FEATURE_COUNT,
  PATTERN_FEATURE_NAMES,
  PATTERN_FEATURE_REGISTRY,
} from './pattern-feature.registry';

import { PatternSnapshotInput } from './pattern-snapshot.types';

type NormalizedFeatureValue = {
  readonly value: number;
  readonly availability: PatternFeatureAvailability;
};

@Injectable()
export class PatternSnapshotBuilder {
  private buildSemanticFingerprint(
    marketState: PatternMarketState,
  ): PatternSemanticFingerprint {
    const {
      trend,
      momentum,
      volatility,
      volume,
      structure,
      regime,
    } = marketState;

    return {
      trend,
      momentum,
      volatility,
      volume,
      structure,
      regime,
      key: [
        `TREND=${trend}`,
        `MOMENTUM=${momentum}`,
        `VOLATILITY=${volatility}`,
        `VOLUME=${volume}`,
        `STRUCTURE=${structure}`,
        `REGIME=${regime}`,
      ].join('|'),
    };
  }

  build(input: PatternSnapshotInput): PatternObservation {
    const marketState = this.buildMarketState(input);

    const featureVector = this.buildFeatureVector(
      input,
      marketState,
    );

    const semanticFingerprint =
      this.buildSemanticFingerprint(marketState);

    return {
      contractVersion: '006A-1.0',
      metadata: {
        snapshotVersion: '006B-SNAPSHOT-1',
        contractVersion: '006A-1.0',
        vectorVersion: '006A-VECTOR-1',
        featureVocabularyVersion: '006B-FEATURE-REGISTRY-1',
      },
      identity: input.identity,
      currentPrice: input.currentPrice,
      marketState,
      technicalEvidence: input.technicalEvidence,
      featureVector,
      semanticFingerprint,
      quality: this.aggregateObservationQuality(
        input.quality,
        featureVector.availability,
      ),
    };
  }

  private buildMarketState(
    input: PatternSnapshotInput,
  ): PatternMarketState {
    const momentum = input.technicalEvidence.momentum;
    const volume = input.technicalEvidence.volume;
    const volatility = input.technicalEvidence.volatility;
    const structure = input.technicalEvidence.marketStructure;

    let momentumState: PatternMarketState['momentum'] =
      'NEUTRAL';

    if (momentum.rsi.zone === 'OVERSOLD') {
      momentumState = 'OVERSOLD';
    } else if (momentum.rsi.zone === 'OVERBOUGHT') {
      momentumState = 'OVERBOUGHT';
    } else if (momentum.rsi.direction === 'BULLISH') {
      momentumState = 'BULLISH';
    } else if (momentum.rsi.direction === 'BEARISH') {
      momentumState = 'BEARISH';
    }

    let volumeState: PatternMarketState['volume'] =
      'UNKNOWN';

    if (volume.mfi.flow === 'ACCUMULATION') {
      volumeState = 'ACCUMULATION';
    } else if (volume.mfi.flow === 'DISTRIBUTION') {
      volumeState = 'DISTRIBUTION';
    } else if (volume.cmf.flow === 'ACCUMULATION') {
      volumeState = 'ACCUMULATION';
    } else if (volume.cmf.flow === 'DISTRIBUTION') {
      volumeState = 'DISTRIBUTION';
    } else if (
      volume.mfi.flow === 'NEUTRAL' ||
      volume.cmf.flow === 'NEUTRAL'
    ) {
      volumeState = 'NEUTRAL';
    }

    let structureState: PatternMarketState['structure'] =
      'UNKNOWN';

    if (structure.bias === 'BULLISH') {
      structureState = 'BULLISH';
    } else if (structure.bias === 'BEARISH') {
      structureState = 'BEARISH';
    } else if (structure.bias === 'RANGE') {
      structureState = 'RANGE';
    } else if (structure.bias === 'TRANSITION') {
      structureState = 'TRANSITION';
    }

    return {
      trend:
        input.marketRegime.trend === 'BULLISH'
          ? 'BULLISH'
          : input.marketRegime.trend === 'BEARISH'
            ? 'BEARISH'
            : 'NEUTRAL',

      momentum: momentumState,

      volatility:
        volatility.zone === 'LOW'
          ? 'LOW'
          : volatility.zone === 'HIGH'
            ? 'HIGH'
            : 'NORMAL',

      volume: volumeState,

      structure: structureState,

      regime: this.mapMarketRegime(
        input.marketRegime.regime,
      ),
    };
  }

  private buildFeatureVector(
    input: PatternSnapshotInput,
    marketState: PatternMarketState,
  ): PatternFeatureVector {
    const evidence = input.technicalEvidence;
    const price = input.currentPrice;

    const featureValues = new Map<string, number>();

    const featureAvailability = new Map<
      string,
      PatternFeatureAvailability
    >();

    const registeredFeatureNames = new Set<string>(
      PATTERN_FEATURE_REGISTRY.map(
        (feature) => feature.id,
      ),
    );

    const push = (
      name: string,
      value: number,
      availability: PatternFeatureAvailability = 'AVAILABLE',
    ): void => {
      if (!registeredFeatureNames.has(name)) {
        throw new Error(
          `006B feature is not registered: ${name}`,
        );
      }

      if (featureValues.has(name)) {
        throw new Error(
          `006B feature was produced more than once: ${name}`,
        );
      }

      if (
        availability !== 'AVAILABLE' &&
        availability !== 'MISSING' &&
        availability !== 'INVALID'
      ) {
        throw new Error(
          `006B invalid availability state for feature: ${name}`,
        );
      }

      featureValues.set(
        name,
        this.clamp01(value),
      );

      featureAvailability.set(
        name,
        availability,
      );
    };

    const pushNormalized = (
      name: string,
      source: unknown,
      normalize: (value: number) => number,
      fallback: number,
    ): void => {
      const result = this.normalizeFeature(
        source,
        normalize,
        fallback,
      );

      push(
        name,
        result.value,
        result.availability,
      );
    };

    const priceAlignment = (
      reference: number | null | undefined,
    ): NormalizedFeatureValue => {
      if (
        price === null ||
        price === undefined
      ) {
        return {
          value: 0.5,
          availability:
            price === null ||
            price === undefined
              ? 'MISSING'
              : 'AVAILABLE',
        };
      }

      if (!Number.isFinite(price)) {
        return {
          value: 0.5,
          availability: 'INVALID',
        };
      }

      if (
        reference === null ||
        reference === undefined
      ) {
        return {
          value: 0.5,
          availability: 'MISSING',
        };
      }

      if (!Number.isFinite(reference)) {
        return {
          value: 0.5,
          availability: 'INVALID',
        };
      }

      if (reference === 0) {
        return {
          value: 0.5,
          availability: 'INVALID',
        };
      }

      const raw =
        ((price - reference) / reference) * 100;

      if (!Number.isFinite(raw)) {
        return {
          value: 0.5,
          availability: 'INVALID',
        };
      }

      return {
        value: this.signedPercentToUnit(raw),
        availability: 'AVAILABLE',
      };
    };

    const averageMovingAverageAlignment = (
      valuesToAverage: Array<
        number | null | undefined
      >,
    ): NormalizedFeatureValue => {
      const present = valuesToAverage.filter(
        (value) =>
          value !== null &&
          value !== undefined,
      );

      if (
        present.some(
          (value) =>
            !Number.isFinite(value as number),
        )
      ) {
        return {
          value: 0.5,
          availability: 'INVALID',
        };
      }

      const valid = present.filter(
        (value): value is number =>
          typeof value === 'number' &&
          Number.isFinite(value),
      );

      if (
        valid.length === 0 ||
        price === null ||
        price === undefined
      ) {
        return {
          value: 0.5,
          availability: 'MISSING',
        };
      }

      if (!Number.isFinite(price)) {
        return {
          value: 0.5,
          availability: 'INVALID',
        };
      }

      const average =
        valid.reduce(
          (sum, value) => sum + value,
          0,
        ) / valid.length;

      return priceAlignment(average);
    };

    const nearestLevelDistance = (
      levels: Array<{
        distanceFromPricePercentage: number;
      }>,
    ): number => {
      if (levels.length === 0) {
        return 0;
      }

      const nearest = levels.reduce(
        (best, current) =>
          Math.abs(
            current.distanceFromPricePercentage,
          ) <
          Math.abs(
            best.distanceFromPricePercentage,
          )
            ? current
            : best,
      );

      return this.distanceToUnit(
        nearest.distanceFromPricePercentage,
      );
    };

    const fibonacci =
      evidence.fibonacci as any;

    const candlestick =
      evidence.candlestick;

    const chartPattern =
      evidence.chartPattern;

    const structure =
      evidence.marketStructure;

    const mtf =
      evidence.multiTimeframe;

    const confluence =
      evidence.technicalConfluence;

    const supportResistance =
      evidence.supportResistance;

    const regime =
      input.marketRegime;

    // ------------------------------------------------------------------
    // PRICE / TREND
    // ------------------------------------------------------------------

    pushNormalized(
      'price.returnPercentage',
      evidence.priceTrend.returns
        .percentageChange,
      (value) =>
        this.signedPercentToUnit(value),
      0.5,
    );

    pushNormalized(
      'price.logReturn',
      evidence.priceTrend.returns
        .logReturn,
      (value) =>
        this.signedValueToUnit(
          value,
          0.1,
        ),
      0.5,
    );

    const smaAlignment =
      averageMovingAverageAlignment(
        Object.values(
          evidence.priceTrend.trend.sma,
        ),
      );

    push(
      'price.smaAlignment',
      smaAlignment.value,
      smaAlignment.availability,
    );

    const emaAlignment =
      averageMovingAverageAlignment(
        Object.values(
          evidence.priceTrend.trend.ema,
        ),
      );

    push(
      'price.emaAlignment',
      emaAlignment.value,
      emaAlignment.availability,
    );

    const wmaAlignment =
      averageMovingAverageAlignment(
        Object.values(
          evidence.priceTrend.trend.wma,
        ),
      );

    push(
      'price.wmaAlignment',
      wmaAlignment.value,
      wmaAlignment.availability,
    );

    const vwapAlignment =
      priceAlignment(
        evidence.priceTrend.trend.vwap,
      );

    push(
      'price.vwapAlignment',
      vwapAlignment.value,
      vwapAlignment.availability,
    );

    // ------------------------------------------------------------------
    // MOMENTUM
    // ------------------------------------------------------------------

    pushNormalized(
      'momentum.rsi',
      evidence.momentum.rsi.value,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'momentum.stochasticK',
      evidence.momentum.stochastic.k,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'momentum.stochasticD',
      evidence.momentum.stochastic.d,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'momentum.williamsR',
      evidence.momentum.williamsR.value,
      (value) =>
        this.signedRangeToUnit(
          value,
          -100,
          0,
        ),
      0.5,
    );

    pushNormalized(
      'momentum.roc',
      evidence.momentum.roc.value,
      (value) =>
        this.signedPercentToUnit(value),
      0.5,
    );

    pushNormalized(
      'momentum.cci',
      evidence.momentum.cci.value,
      (value) =>
        this.signedValueToUnit(
          value,
          200,
        ),
      0.5,
    );

    pushNormalized(
      'momentum.momentum',
      evidence.momentum.momentum.value,
      (value) =>
        this.signedValueToUnit(
          value,
          100,
        ),
      0.5,
    );

    // ------------------------------------------------------------------
    // VOLATILITY
    // ------------------------------------------------------------------

    const atrSource =
      evidence.volatility.atr.value;

    if (
      price === null ||
      price === undefined
    ) {
      push(
        'volatility.atrRelativeToPrice',
        0,
        'MISSING',
      );
    } else if (!Number.isFinite(price)) {
      push(
        'volatility.atrRelativeToPrice',
        0,
        'INVALID',
      );
    } else if (
      atrSource === null ||
      atrSource === undefined
    ) {
      push(
        'volatility.atrRelativeToPrice',
        0,
        'MISSING',
      );
    } else if (!Number.isFinite(atrSource)) {
      push(
        'volatility.atrRelativeToPrice',
        0,
        'INVALID',
      );
    } else if (price <= 0) {
      push(
        'volatility.atrRelativeToPrice',
        0,
        'INVALID',
      );
    } else {
      push(
        'volatility.atrRelativeToPrice',
        this.positivePercentToUnit(
          (atrSource / price) * 100,
        ),
        'AVAILABLE',
      );
    }

    const bollingerPercentB =
      evidence.volatility.bollinger
        .percentB;

    pushNormalized(
      'volatility.bollingerPercentB',
      bollingerPercentB === null ||
      bollingerPercentB === undefined
        ? bollingerPercentB
        : bollingerPercentB * 100,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'volatility.bollingerBandwidth',
      evidence.volatility.bollinger
        .bandwidth,
      (value) =>
        this.positivePercentToUnit(value),
      0,
    );

    pushNormalized(
      'volatility.historical',
      evidence.volatility.historical.value,
      (value) =>
        this.positivePercentToUnit(value),
      0,
    );

    // ------------------------------------------------------------------
    // VOLUME
    // ------------------------------------------------------------------

    pushNormalized(
      'volume.relativeVolume',
      evidence.volume.relativeVolume.value,
      (value) =>
        this.ratioToUnit(value),
      0.5,
    );

    pushNormalized(
      'volume.mfi',
      evidence.volume.mfi.value,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'volume.cmf',
      evidence.volume.cmf.value,
      (value) =>
        this.signedRangeToUnit(
          value,
          -1,
          1,
        ),
      0.5,
    );

    pushNormalized(
      'volume.divergenceStrength',
      evidence.volume.divergence.strength,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    if (
      evidence.volume.divergence.detected ===
      null ||
      evidence.volume.divergence.detected ===
      undefined
    ) {
      push(
        'volume.divergenceDetected',
        0,
        'MISSING',
      );
    } else {
      push(
        'volume.divergenceDetected',
        evidence.volume.divergence.detected
          ? 1
          : 0,
        'AVAILABLE',
      );
    }

    // ------------------------------------------------------------------
    // SUPPORT / RESISTANCE
    // ------------------------------------------------------------------

    pushNormalized(
      'supportResistance.confidence',
      supportResistance.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    push(
      'supportResistance.nearestSupport',
      nearestLevelDistance(
        supportResistance.supportLevels,
      ),
      supportResistance.supportLevels.length >
      0
        ? 'AVAILABLE'
        : 'MISSING',
    );

    push(
      'supportResistance.nearestResistance',
      nearestLevelDistance(
        supportResistance.resistanceLevels,
      ),
      supportResistance.resistanceLevels
        .length > 0
        ? 'AVAILABLE'
        : 'MISSING',
    );

    pushNormalized(
      'supportResistance.breakoutStrength',
      supportResistance.breakout
        .percentageBeyondLevel,
      (value) =>
        this.positivePercentToUnit(value),
      0,
    );

    if (
      supportResistance.breakout
        .confirmed === null ||
      supportResistance.breakout
        .confirmed === undefined
    ) {
      push(
        'supportResistance.breakoutConfirmed',
        0,
        'MISSING',
      );
    } else {
      push(
        'supportResistance.breakoutConfirmed',
        supportResistance.breakout
          .confirmed
          ? 1
          : 0,
      );
    }

    // ------------------------------------------------------------------
    // FIBONACCI
    // ------------------------------------------------------------------

    pushNormalized(
      'fibonacci.confidence',
      fibonacci.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'fibonacci.strongestLevelRelevance',
      fibonacci.strongestLevel
        ?.relevance,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'fibonacci.strongestLevelDistance',
      fibonacci.strongestLevel
        ?.distanceFromPricePercentage,
      (value) =>
        this.distanceToUnit(value),
      0,
    );

    pushNormalized(
      'fibonacci.strongestZoneStrength',
      fibonacci.strongestZone?.strength,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'fibonacci.strongestConfluenceStrength',
      fibonacci.strongestConfluence
        ?.strength,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'fibonacci.mtfAlignment',
      fibonacci.strongestMtfAlignment
        ?.alignmentScore,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    // ------------------------------------------------------------------
    // CANDLESTICK
    // ------------------------------------------------------------------

    pushNormalized(
      'candlestick.confidence',
      candlestick.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'candlestick.bodyPercent',
      candlestick.anatomy?.bodyPercent,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    push(
      'candlestick.patternPresent',
      candlestick.patterns.length > 0
        ? 1
        : 0,
      candlestick.patterns
        ? 'AVAILABLE'
        : 'MISSING',
    );

    pushNormalized(
      'candlestick.patternConfidence',
      candlestick.strongestPattern
        ?.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    const candlestickStrength =
      candlestick.strongestPattern
        ?.strength;

    if (
      candlestickStrength === null ||
      candlestickStrength === undefined
    ) {
      push(
        'candlestick.patternStrength',
        0,
        'MISSING',
      );
    } else {
      push(
        'candlestick.patternStrength',
        this.strengthToUnit(
          candlestickStrength,
        ),
        'AVAILABLE',
      );
    }

    // ------------------------------------------------------------------
    // CHART PATTERN
    // ------------------------------------------------------------------

    pushNormalized(
      'chartPattern.confidence',
      chartPattern.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    push(
      'chartPattern.patternPresent',
      chartPattern.patterns.length > 0
        ? 1
        : 0,
      chartPattern.patterns
        ? 'AVAILABLE'
        : 'MISSING',
    );

    const chartPatternStrength =
      chartPattern.strongestPattern
        ?.strength;

    if (
      chartPatternStrength === null ||
      chartPatternStrength === undefined
    ) {
      push(
        'chartPattern.patternStrength',
        0,
        'MISSING',
      );
    } else {
      push(
        'chartPattern.patternStrength',
        this.strengthToUnit(
          chartPatternStrength,
        ),
        'AVAILABLE',
      );
    }

    // ------------------------------------------------------------------
    // MARKET STRUCTURE
    // ------------------------------------------------------------------

    pushNormalized(
      'marketStructure.confidence',
      structure.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    if (
      structure.latestEvent === null ||
      structure.latestEvent === undefined
    ) {
      push(
        'marketStructure.eventPresent',
        0,
        'MISSING',
      );
    } else {
      push(
        'marketStructure.eventPresent',
        1,
        'AVAILABLE',
      );
    }

    // ------------------------------------------------------------------
    // MULTI-TIMEFRAME
    // ------------------------------------------------------------------

    pushNormalized(
      'multiTimeframe.agreement',
      mtf.confluence.agreementScore,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'multiTimeframe.weightedAgreement',
      mtf.confluence.weightedAgreementScore,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    const timeframeCount =
      mtf.intervals.length;

    const analyzedCount =
      mtf.analyses.length;

    push(
      'multiTimeframe.timeframeCoverage',
      timeframeCount > 0
        ? analyzedCount / timeframeCount
        : 0,
      timeframeCount > 0
        ? 'AVAILABLE'
        : 'MISSING',
    );

    // ------------------------------------------------------------------
    // TECHNICAL CONFLUENCE
    // ------------------------------------------------------------------

    pushNormalized(
      'technicalConfluence.score',
      confluence.score,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'technicalConfluence.agreement',
      confluence.agreementScore,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'technicalConfluence.confidence',
      confluence.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    const conflictSeverity =
      this.maximumConflictSeverity(
        confluence.conflicts,
      );

    push(
      'technicalConfluence.conflictSeverity',
      this.percentToUnit(
        conflictSeverity,
      ),
      confluence.conflicts.length > 0
        ? 'AVAILABLE'
        : 'MISSING',
    );

    // ------------------------------------------------------------------
    // MARKET REGIME
    // ------------------------------------------------------------------

    pushNormalized(
      'regime.confidence',
      regime.confidence,
      (value) =>
        this.percentToUnit(value),
      0.5,
    );

    pushNormalized(
      'regime.returnPercentage',
      regime.evidence.returnPercentage,
      (value) =>
        this.signedPercentToUnit(value),
      0.5,
    );

    pushNormalized(
      'regime.volatilityPercentage',
      regime.evidence.volatilityPercentage,
      (value) =>
        this.positivePercentToUnit(value),
      0,
    );

    pushNormalized(
      'regime.priceRangePercentage',
      regime.evidence.priceRangePercentage,
      (value) =>
        this.positivePercentToUnit(value),
      0,
    );

    // ------------------------------------------------------------------
    // OBSERVATION QUALITY
    // ------------------------------------------------------------------

    pushNormalized(
      'quality.score',
      input.quality.score,
      (value) =>
        this.clamp01(value),
      0,
    );

    // ------------------------------------------------------------------
    // HARD INVARIANTS
    // ------------------------------------------------------------------

    if (
      featureValues.size !==
      PATTERN_FEATURE_COUNT
    ) {
      throw new Error(
        `006B feature count mismatch: expected ${PATTERN_FEATURE_COUNT}, produced ${featureValues.size}`,
      );
    }

    for (
      const featureName of PATTERN_FEATURE_NAMES
    ) {
      if (!featureValues.has(featureName)) {
        throw new Error(
          `006B registered feature was not produced: ${featureName}`,
        );
      }

      if (
        !featureAvailability.has(
          featureName,
        )
      ) {
        throw new Error(
          `006B availability was not produced: ${featureName}`,
        );
      }
    }

    if (
      featureValues.size !==
      featureAvailability.size
    ) {
      throw new Error(
        `006B feature/availability alignment mismatch: values=${featureValues.size}, availability=${featureAvailability.size}`,
      );
    }

    const names = [
      ...PATTERN_FEATURE_NAMES,
    ];

    const values =
      PATTERN_FEATURE_REGISTRY.map(
        (feature) =>
          featureValues.get(
            feature.id,
          )!,
      );

    const availability =
      PATTERN_FEATURE_REGISTRY.map(
        (feature) =>
          featureAvailability.get(
            feature.id,
          ) ?? 'MISSING',
      );

    this.validateFeatureVectorInvariant(
      names,
      values,
      availability,
    );

    return {
      version: '006A-VECTOR-1',
      names,
      values,
      availability,
    };
  }

  private normalizeFeature(
    source: unknown,
    normalize: (value: number) => number,
    fallback: number,
  ): NormalizedFeatureValue {
    if (
      source === null ||
      source === undefined
    ) {
      return {
        value: fallback,
        availability: 'MISSING',
      };
    }

    if (
      typeof source !== 'number' ||
      !Number.isFinite(source)
    ) {
      return {
        value: fallback,
        availability: 'INVALID',
      };
    }

    const normalized =
      normalize(source);

    if (!Number.isFinite(normalized)) {
      return {
        value: fallback,
        availability: 'INVALID',
      };
    }

    return {
      value: this.clamp01(normalized),
      availability: 'AVAILABLE',
    };
  }

  private signedPercentToUnit(
    value: number,
  ): number {
    if (!Number.isFinite(value)) {
      return 0.5;
    }

    return this.clamp01(
      0.5 +
        0.5 *
          Math.tanh(value / 10),
    );
  }

  private signedValueToUnit(
    value: number,
    scale: number,
  ): number {
    if (
      !Number.isFinite(value) ||
      !Number.isFinite(scale) ||
      scale <= 0
    ) {
      return 0.5;
    }

    return this.clamp01(
      0.5 +
        0.5 *
          Math.tanh(value / scale),
    );
  }

  private percentToUnit(
    value: number,
  ): number {
    if (!Number.isFinite(value)) {
      return 0.5;
    }

    return this.clamp01(
      value / 100,
    );
  }

  private positivePercentToUnit(
    value: number,
  ): number {
    if (!Number.isFinite(value)) {
      return 0;
    }

    return this.clamp01(
      1 -
        Math.exp(
          -Math.abs(value) / 10,
        ),
    );
  }

  private signedRangeToUnit(
    value: number,
    minimum: number,
    maximum: number,
  ): number {
    if (
      !Number.isFinite(value) ||
      maximum <= minimum
    ) {
      return 0.5;
    }

    return this.clamp01(
      (value - minimum) /
        (maximum - minimum),
    );
  }

  private ratioToUnit(
    value: number,
  ): number {
    if (
      !Number.isFinite(value) ||
      value <= 0
    ) {
      return 0.5;
    }

    return this.clamp01(
      0.5 +
        0.5 *
          Math.tanh(
            Math.log(value),
          ),
    );
  }

  private distanceToUnit(
    value: number,
  ): number {
    if (!Number.isFinite(value)) {
      return 0;
    }

    return this.clamp01(
      Math.exp(
        -Math.abs(value) / 5,
      ),
    );
  }

  private strengthToUnit(
    value: string,
  ): number {
    switch (value) {
      case 'WEAK':
        return 1 / 3;

      case 'MODERATE':
        return 2 / 3;

      case 'STRONG':
        return 1;

      default:
        return 0;
    }
  }

  private maximumConflictSeverity(
    conflicts: readonly {
      readonly severity: number;
    }[],
  ): number {
    if (conflicts.length === 0) {
      return 0;
    }

    const severities =
      conflicts.map(
        (conflict) =>
          conflict.severity,
      );

    if (
      severities.some(
        (severity) =>
          !Number.isFinite(severity),
      )
    ) {
      return 0;
    }

    return Math.max(
      ...severities,
    );
  }

  private mapMarketRegime(
    regime: PatternSnapshotInput['marketRegime']['regime'],
  ): PatternMarketState['regime'] {
    switch (regime) {
      case 'BULLISH_TREND':
        return 'TRENDING_BULLISH';

      case 'BEARISH_TREND':
        return 'TRENDING_BEARISH';

      case 'LOW_VOLATILITY_RANGE':
        return 'LOW_VOLATILITY';

      case 'HIGH_VOLATILITY_RANGE':
        return 'HIGH_VOLATILITY';

      case 'NEUTRAL_RANGE':
        return 'RANGE';

      default:
        return 'UNKNOWN';
    }
  }

  private aggregateObservationQuality(
    inputQuality: PatternObservationQuality,
    featureAvailability: readonly PatternFeatureAvailability[],
  ): PatternObservationQuality {
    const totalFeatures = featureAvailability.length;

    const missingFeatureCount = featureAvailability.filter(
      (state) => state === 'MISSING',
    ).length;

    const invalidFeatureCount = featureAvailability.filter(
      (state) => state === 'INVALID',
    ).length;

    const availableFeatureCount =
      totalFeatures - missingFeatureCount - invalidFeatureCount;

    const featureCoverage =
      totalFeatures === 0
        ? 0
        : availableFeatureCount / totalFeatures;

    const issueCount =
      missingFeatureCount + invalidFeatureCount;

    const valid =
      invalidFeatureCount === 0 &&
      featureCoverage > 0 &&
      !inputQuality.staleData;

    return {
      score: this.clamp01(
        Number.isFinite(inputQuality.score)
          ? inputQuality.score
          : 0,
      ),
      valid,
      issueCount,
      featureCoverage: this.clamp01(featureCoverage),
      missingFeatureCount,
      invalidFeatureCount,
      staleData: Boolean(inputQuality.staleData),
      timeframeCoverage: this.clamp01(
        Number.isFinite(inputQuality.timeframeCoverage)
          ? inputQuality.timeframeCoverage
          : 0,
      ),
    };
  }

  private validateFeatureVectorInvariant(
    names: readonly string[],
    values: readonly number[],
    availability: readonly PatternFeatureAvailability[],
  ): void {
    if (names.length !== PATTERN_FEATURE_COUNT) {
      throw new Error(
        `Pattern feature vector name count mismatch: expected ${PATTERN_FEATURE_COUNT}, received ${names.length}.`,
      );
    }

    if (values.length !== PATTERN_FEATURE_COUNT) {
      throw new Error(
        `Pattern feature vector value count mismatch: expected ${PATTERN_FEATURE_COUNT}, received ${values.length}.`,
      );
    }

    if (availability.length !== PATTERN_FEATURE_COUNT) {
      throw new Error(
        `Pattern feature vector availability count mismatch: expected ${PATTERN_FEATURE_COUNT}, received ${availability.length}.`,
      );
    }

    for (let index = 0; index < PATTERN_FEATURE_COUNT; index++) {
      const registryFeature = PATTERN_FEATURE_REGISTRY[index];

      if (names[index] !== registryFeature.id) {
        throw new Error(
          `Pattern feature vector order mismatch at index ${index}: expected ${registryFeature.id}, received ${names[index]}.`,
        );
      }

      const value = values[index];

      if (!Number.isFinite(value)) {
        throw new Error(
          `Pattern feature vector contains non-finite value at index ${index}.`,
        );
      }

      if (value < 0 || value > 1) {
        throw new Error(
          `Pattern feature vector contains out-of-range value at index ${index}: ${value}.`,
        );
      }

      const state = availability[index];

      if (
        state !== 'AVAILABLE' &&
        state !== 'MISSING' &&
        state !== 'INVALID'
      ) {
        throw new Error(
          `Pattern feature vector contains invalid availability state at index ${index}: ${state}.`,
        );
      }
    }
  }
  private clamp01(
    value: number,
  ): number {
    if (!Number.isFinite(value)) {
      return 0;
    }

    return Math.min(
      1,
      Math.max(0, value),
    );
  }
}








