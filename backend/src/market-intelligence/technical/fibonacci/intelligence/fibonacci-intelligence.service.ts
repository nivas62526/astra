import { Injectable } from '@nestjs/common';

import {
  FibonacciExtensionLevel,
  FibonacciExtensionResult,
} from '../extension/fibonacci-extension.types';

import {
  FibonacciProjectionLevel,
  FibonacciProjectionResult,
} from '../projection/fibonacci-projection.types';

import {
  FibonacciRetracementLevel,
  FibonacciRetracementResult,
} from '../retracement/fibonacci-retracement.types';

import {
  FibonacciSwingAnalysis,
} from '../swing/fibonacci-swing.types';

import {
  FibonacciZone,
  FibonacciZoneDirection,
  FibonacciZoneInteraction,
  FibonacciZoneResult,
} from '../zones/fibonacci-zones.types';

import {
  FibonacciConfluence,
  FibonacciConfluenceResult,
} from '../confluence/fibonacci-confluence.types';

import {
  FibonacciMtfAlignment,
  FibonacciMtfResult,
} from '../mtf/fibonacci-mtf.types';

import {
  FibonacciIntelligenceBias,
  FibonacciIntelligenceEvidence,
  FibonacciIntelligenceInput,
  FibonacciIntelligenceKeyLevel,
  FibonacciIntelligenceLevelSource,
  FibonacciIntelligenceResult,
} from './fibonacci-intelligence.types';

@Injectable()
export class FibonacciIntelligenceService {
  calculate(
    input: FibonacciIntelligenceInput,
  ): FibonacciIntelligenceResult {
    this.validateInput(input);

    const currentPrice = this.resolveCurrentPrice(input);

    const strongestLevel = this.findStrongestLevel(
      input.retracement,
      input.extension,
      input.projection,
    );

    const strongestZone =
      this.findStrongestZone(input.zones);

    const strongestConfluence =
      input.confluence.strongestConfluence ??
      this.findStrongestConfluence(
        input.confluence,
      );

    const strongestMtfAlignment =
      input.mtf.strongestAlignment ??
      this.findStrongestMtfAlignment(
        input.mtf,
      );

    const nearestZone =
      input.zones.nearestZone;

    const nearestConfluence =
      input.confluence.nearestConfluence;

    const nearestMtfAlignment =
      input.mtf.nearestAlignment;

    const currentPriceInteraction =
      this.resolveCurrentPriceInteraction(
        nearestConfluence,
        nearestZone,
      );

    const directionalBias =
      this.calculateDirectionalBias(
        input,
        strongestZone,
        strongestConfluence,
        strongestMtfAlignment,
      );

    const evidence =
      this.buildEvidence(
        input,
        strongestZone,
        strongestConfluence,
        strongestMtfAlignment,
      );

    const componentConfidence = {
      swing: input.swing.confidence,
      retracement: input.retracement.confidence,
      extension: input.extension.confidence,
      projection: input.projection.confidence,
      zones: input.zones.confidence,
      confluence: input.confluence.confidence,
      mtf: input.mtf.confidence,
    };

    const confidence =
      this.calculateConfidence(
        componentConfidence,
        strongestConfluence,
        strongestMtfAlignment,
        currentPrice,
      );

    return {
      currentPrice,

      swing: input.swing,
      retracement: input.retracement,
      extension: input.extension,
      projection: input.projection,
      zones: input.zones,
      confluence: input.confluence,
      mtf: input.mtf,

      directionalBias,

      strongestLevel,
      strongestZone,
      strongestConfluence,
      strongestMtfAlignment,

      nearestZone,
      nearestConfluence,
      nearestMtfAlignment,

      currentPriceInteraction,

      evidence,

      componentConfidence,

      confidence,
    };
  }

  private validateInput(
    input: FibonacciIntelligenceInput,
  ): void {
    if (!input) {
      throw new Error(
        'Fibonacci intelligence input is required',
      );
    }

    const requiredSections: Array<
      keyof FibonacciIntelligenceInput
    > = [
      'swing',
      'retracement',
      'extension',
      'projection',
      'zones',
      'confluence',
      'mtf',
    ];

    for (const section of requiredSections) {
      if (!input[section]) {
        throw new Error(
          `Fibonacci intelligence ${section} result is required`,
        );
      }
    }
  }

  private resolveCurrentPrice(
    input: FibonacciIntelligenceInput,
  ): number | null {
    const candidates = [
      input.swing.currentPrice,
      input.retracement.currentPrice,
      input.extension.currentPrice,
      input.projection.currentPrice,
      input.zones.currentPrice,
      input.confluence.currentPrice,
      input.mtf.currentPrice,
    ];

    const defined = candidates.filter(
      (price): price is number =>
        price !== null &&
        price !== undefined,
    );

    if (defined.length === 0) {
      return null;
    }

    const first = defined[0];

    if (
      defined.some(
        (price) => price !== first,
      )
    ) {
      throw new Error(
        'Fibonacci intelligence current price is inconsistent across components',
      );
    }

    return first;
  }

  private findStrongestLevel(
    retracement: FibonacciRetracementResult,
    extension: FibonacciExtensionResult,
    projection: FibonacciProjectionResult,
  ): FibonacciIntelligenceKeyLevel | null {
    const candidates: FibonacciIntelligenceKeyLevel[] = [
      ...retracement.levels.map(
        (level: FibonacciRetracementLevel) =>
          this.toKeyLevel(
            'RETRACEMENT',
            level,
          ),
      ),

      ...extension.levels.map(
        (level: FibonacciExtensionLevel) =>
          this.toKeyLevel(
            'EXTENSION',
            level,
          ),
      ),

      ...projection.levels.map(
        (level: FibonacciProjectionLevel) =>
          this.toKeyLevel(
            'PROJECTION',
            level,
          ),
      ),
    ];

    return (
      candidates.sort(
        (a, b) =>
          b.relevance - a.relevance ||
          a.distanceFromPricePercentage -
            b.distanceFromPricePercentage ||
          a.price - b.price ||
          a.source.localeCompare(b.source) ||
          a.ratio - b.ratio,
      )[0] ?? null
    );
  }

  private toKeyLevel(
    source: FibonacciIntelligenceLevelSource,
    level:
      | FibonacciRetracementLevel
      | FibonacciExtensionLevel
      | FibonacciProjectionLevel,
  ): FibonacciIntelligenceKeyLevel {
    return {
      source,
      ratio: level.ratio,
      label: level.label,
      price: level.price,
      relevance: level.relevance,
      distanceFromPricePercentage:
        level.distanceFromPricePercentage,
      state: this.resolveLevelState(level),
    };
  }

  private resolveLevelState(
    level:
      | FibonacciRetracementLevel
      | FibonacciExtensionLevel
      | FibonacciProjectionLevel,
  ): string {
    if ('broken' in level) {
      if (level.broken) return 'BROKEN';
      if (level.crossed) return 'CROSSED';
      if (level.touched) return 'TOUCHED';
      return 'PENDING';
    }

    if (level.crossed) return 'CROSSED';
    if (level.reached) return 'REACHED';
    if (level.touched) return 'TOUCHED';

    return 'PENDING';
  }

  private findStrongestConfluence(
    result: FibonacciConfluenceResult,
  ): FibonacciConfluence | null {
    return (
      [...result.confluences].sort(
        (a, b) =>
          b.strength - a.strength ||
          b.sourceCount - a.sourceCount ||
          b.uniqueSourceTypes -
            a.uniqueSourceTypes ||
          a.centerPrice - b.centerPrice ||
          a.id.localeCompare(b.id),
      )[0] ?? null
    );
  }

  private findStrongestMtfAlignment(
    result: FibonacciMtfResult,
  ): FibonacciMtfAlignment | null {
    return (
      [...result.alignments].sort(
        (a, b) =>
          b.alignmentScore -
            a.alignmentScore ||
          b.timeframeCount -
            a.timeframeCount ||
          b.averageZoneStrength -
            a.averageZoneStrength ||
          a.centerPrice - b.centerPrice ||
          a.id.localeCompare(b.id),
      )[0] ?? null
    );
  }

  private findStrongestZone(
    result: FibonacciZoneResult,
  ): FibonacciZone | null {
    return (
      [...result.zones].sort(
        (a, b) =>
          b.strength - a.strength ||
          a.centerPrice - b.centerPrice ||
          a.id.localeCompare(b.id),
      )[0] ?? null
    );
  }

  private resolveCurrentPriceInteraction(
    confluence: FibonacciConfluence | null,
    zone: FibonacciZone | null,
  ): FibonacciZoneInteraction | null {
    if (confluence) {
      return confluence.interaction;
    }

    if (zone) {
      return zone.interaction;
    }

    return null;
  }

  private calculateDirectionalBias(
    input: FibonacciIntelligenceInput,
    strongestZone: FibonacciZone | null,
    strongestConfluence: FibonacciConfluence | null,
    strongestMtfAlignment: FibonacciMtfAlignment | null,
  ): FibonacciIntelligenceBias {
    const scores: Record<
      FibonacciIntelligenceBias,
      number
    > = {
      BULLISH: 0,
      BEARISH: 0,
      NEUTRAL: 0,
    };

    this.addDirectionScore(
      scores,
      input.swing.primaryPair?.direction ?? 'NEUTRAL',
      input.swing.primaryPair?.strength ?? 0,
      1.25,
    );

    this.addDirectionScore(
      scores,
      input.retracement.direction,
      input.retracement.confidence,
      0.75,
    );

    this.addDirectionScore(
      scores,
      input.extension.direction,
      input.extension.confidence,
      0.75,
    );

    this.addDirectionScore(
      scores,
      input.projection.direction,
      input.projection.confidence,
      0.75,
    );

    if (strongestZone) {
      this.addDirectionScore(
        scores,
        strongestZone.direction,
        strongestZone.strength,
        1,
      );
    }

    if (strongestConfluence) {
      this.addDirectionScore(
        scores,
        strongestConfluence.direction,
        strongestConfluence.strength,
        1.5,
      );
    }

    if (strongestMtfAlignment) {
      this.addDirectionScore(
        scores,
        strongestMtfAlignment.direction,
        strongestMtfAlignment.alignmentScore,
        2,
      );
    }

    const maxScore = Math.max(
      ...Object.values(scores),
    );

    const winners = (
      Object.keys(scores) as FibonacciIntelligenceBias[]
    ).filter(
      (direction) =>
        scores[direction] === maxScore,
    );

    return winners.length === 1
      ? winners[0]
      : 'NEUTRAL';
  }

  private addDirectionScore(
    scores: Record<
      FibonacciIntelligenceBias,
      number
    >,
    direction: FibonacciZoneDirection,
    strength: number,
    weight: number,
  ): void {
    scores[direction] +=
      Math.max(0, Math.min(100, strength)) *
      weight;
  }

  private buildEvidence(
    input: FibonacciIntelligenceInput,
    strongestZone: FibonacciZone | null,
    strongestConfluence: FibonacciConfluence | null,
    strongestMtfAlignment: FibonacciMtfAlignment | null,
  ): FibonacciIntelligenceEvidence[] {
    const evidence: FibonacciIntelligenceEvidence[] = [];

    if (input.swing.primaryPair) {
      evidence.push({
        source: 'SWING',
        direction:
          input.swing.primaryPair.direction,
        strength:
          input.swing.primaryPair.strength,
        description:
          `Primary swing pair is ${input.swing.primaryPair.direction} with ${input.swing.primaryPair.strength} strength.`,
      });
    }

    if (input.retracement.levels.length > 0) {
      evidence.push({
        source: 'RETRACEMENT',
        direction:
          input.retracement.direction,
        strength:
          input.retracement.confidence,
        description:
          `Retracement structure is ${input.retracement.direction} with ${input.retracement.levels.length} levels.`,
      });
    }

    if (input.extension.levels.length > 0) {
      evidence.push({
        source: 'EXTENSION',
        direction:
          input.extension.direction,
        strength:
          input.extension.confidence,
        description:
          `Extension structure is ${input.extension.direction} with ${input.extension.levels.length} targets.`,
      });
    }

    if (input.projection.levels.length > 0) {
      evidence.push({
        source: 'PROJECTION',
        direction:
          input.projection.direction,
        strength:
          input.projection.confidence,
        description:
          `Projection structure is ${input.projection.direction} with ${input.projection.levels.length} targets.`,
      });
    }

    if (strongestZone) {
      evidence.push({
        source: 'ZONE',
        direction:
          strongestZone.direction,
        strength:
          strongestZone.strength,
        description:
          `Strongest Fibonacci zone is centered at ${strongestZone.centerPrice}.`,
      });
    }

    if (strongestConfluence) {
      evidence.push({
        source: 'CONFLUENCE',
        direction:
          strongestConfluence.direction,
        strength:
          strongestConfluence.strength,
        description:
          `Strongest Fibonacci confluence contains ${strongestConfluence.sourceCount} independent sources.`,
      });
    }

    if (strongestMtfAlignment) {
      evidence.push({
        source: 'MTF',
        direction:
          strongestMtfAlignment.direction,
        strength:
          strongestMtfAlignment.alignmentScore,
        description:
          `MTF Fibonacci alignment spans ${strongestMtfAlignment.timeframeCount} timeframes.`,
      });
    }

    return evidence;
  }

  private calculateConfidence(
    componentConfidence: FibonacciIntelligenceResult['componentConfidence'],
    strongestConfluence: FibonacciConfluence | null,
    strongestMtfAlignment: FibonacciMtfAlignment | null,
    currentPrice: number | null,
  ): number {
    const values = Object.values(
      componentConfidence,
    );

    const average =
      values.reduce(
        (sum, value) => sum + value,
        0,
      ) / values.length;

    let confidence = average * 0.65;

    if (strongestConfluence) {
      confidence +=
        Math.min(
          15,
          strongestConfluence.strength * 0.15,
        );
    }

    if (strongestMtfAlignment) {
      confidence +=
        Math.min(
          15,
          strongestMtfAlignment.alignmentScore *
            0.15,
        );
    }

    if (currentPrice !== null) {
      confidence += 5;
    }

    return Number(
      Math.min(100, confidence).toFixed(8),
    );
  }
}


