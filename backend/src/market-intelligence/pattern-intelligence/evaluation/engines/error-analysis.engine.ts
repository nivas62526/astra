/**
 * ASTRA 006G-J — Confusion / Error Analysis Engine
 *
 * Builds detailed error analysis for model evaluation.
 *
 * Analyzes:
 *   - Confusion matrix breakdown
 *   - Error rate overall and by class
 *   - Error distribution by regime
 *   - Top error records with full context
 *   - ASTRA-specific: false bullish, false bearish,
 *     missed bullish, missed bearish
 *
 * Every important error retains:
 *   timestamp, symbol, timeframe, regime, feature version,
 *   actual class, predicted class, model score, evaluation window
 *
 * This allows future investigation of error patterns.
 */

import {
  ErrorAnalysis,
  ErrorRecord,
  ConfusionMatrix,
  PredictionRecord,
} from '../evaluation.types';
import { ClassificationMetricsEngine } from './classification-metrics.engine';

// ---------------------------------------------------------------------------
// Error Analysis Engine
// ---------------------------------------------------------------------------

export class ErrorAnalysisEngine {
  private readonly metricsEngine = new ClassificationMetricsEngine();

  /**
   * Build detailed error analysis from predictions.
   *
   * @param predictions - Structured prediction records
   * @param maxTopErrors - Maximum number of top error records to retain
   */
  analyze(
    predictions: readonly PredictionRecord[],
    maxTopErrors: number = 50,
  ): ErrorAnalysis {
    if (predictions.length === 0) {
      return this.emptyResult();
    }

    // --- Extract labels ---
    const actualLabels = predictions.map((p) => p.actualLabel);
    const predictedLabels = predictions.map((p) => p.predictedLabel);
    const classes = [
      ...new Set([...actualLabels, ...predictedLabels]),
    ].sort((a, b) => a - b);

    // --- Confusion matrix ---
    const confusionMatrix = this.metricsEngine.buildConfusionMatrix(
      actualLabels,
      predictedLabels,
      classes,
    );

    // --- Error records ---
    const errorRecords: ErrorRecord[] = [];

    for (const pred of predictions) {
      if (pred.actualLabel !== pred.predictedLabel) {
        errorRecords.push(
          Object.freeze({
            observationId: pred.observationId,
            timestamp: pred.timestamp,
            symbol: pred.symbol,
            timeframe: pred.timeframe,
            regime: pred.regime,
            actualClass: pred.actualLabel,
            predictedClass: pred.predictedLabel,
            modelScore: pred.modelScore,
            evaluationWindow: pred.evaluationWindow,
          }),
        );
      }
    }

    const totalErrors = errorRecords.length;
    const errorRate =
      predictions.length > 0 ? totalErrors / predictions.length : 0;

    // --- Top errors (sorted by model score descending — high-confidence errors first) ---
    const topErrors = [...errorRecords]
      .sort((a, b) => b.modelScore - a.modelScore)
      .slice(0, maxTopErrors);

    // --- Errors by class ---
    const errorsByClass: Record<string, number> = {};
    for (const c of classes) {
      errorsByClass[String(c)] = 0;
    }
    for (const err of errorRecords) {
      const key = `${err.actualClass}→${err.predictedClass}`;
      errorsByClass[key] = (errorsByClass[key] ?? 0) + 1;
    }

    // --- Errors by regime ---
    const errorsByRegime: Record<string, number> = {};
    for (const err of errorRecords) {
      const regime = err.regime || 'UNKNOWN';
      errorsByRegime[regime] = (errorsByRegime[regime] ?? 0) + 1;
    }

    return Object.freeze({
      confusionMatrix,
      totalErrors,
      errorRate,
      topErrors: Object.freeze(topErrors),
      errorsByClass: Object.freeze(errorsByClass),
      errorsByRegime: Object.freeze(errorsByRegime),
    });
  }

  // =========================================================================
  // ASTRA-specific error categorization
  // =========================================================================

  /**
   * Categorize errors into ASTRA-specific market error types.
   *
   * Assumes class encoding:
   *   0 = NEGATIVE (bearish)
   *   1 = NEUTRAL
   *   2 = POSITIVE (bullish)
   *
   * Returns counts of:
   *   - falseBullish: predicted bullish, actually not bullish
   *   - falseBearish: predicted bearish, actually not bearish
   *   - missedBullish: actually bullish, model missed it
   *   - missedBearish: actually bearish, model missed it
   */
  categorizeMarketErrors(
    predictions: readonly PredictionRecord[],
    bullishClass: number = 2,
    bearishClass: number = 0,
  ): MarketErrorCategories {
    let falseBullish = 0;
    let falseBearish = 0;
    let missedBullish = 0;
    let missedBearish = 0;

    for (const pred of predictions) {
      if (pred.actualLabel === pred.predictedLabel) continue;

      // False bullish: predicted bullish, actually not
      if (
        pred.predictedLabel === bullishClass &&
        pred.actualLabel !== bullishClass
      ) {
        falseBullish++;
      }

      // False bearish: predicted bearish, actually not
      if (
        pred.predictedLabel === bearishClass &&
        pred.actualLabel !== bearishClass
      ) {
        falseBearish++;
      }

      // Missed bullish: actually bullish, model missed
      if (
        pred.actualLabel === bullishClass &&
        pred.predictedLabel !== bullishClass
      ) {
        missedBullish++;
      }

      // Missed bearish: actually bearish, model missed
      if (
        pred.actualLabel === bearishClass &&
        pred.predictedLabel !== bearishClass
      ) {
        missedBearish++;
      }
    }

    return Object.freeze({
      falseBullish,
      falseBearish,
      missedBullish,
      missedBearish,
      totalPredictions: predictions.length,
    });
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(): ErrorAnalysis {
    return Object.freeze({
      confusionMatrix: Object.freeze({
        classes: Object.freeze([]),
        matrix: Object.freeze([]),
        truePositives: Object.freeze({}),
        falsePositives: Object.freeze({}),
        trueNegatives: Object.freeze({}),
        falseNegatives: Object.freeze({}),
      }),
      totalErrors: 0,
      errorRate: 0,
      topErrors: Object.freeze([]),
      errorsByClass: Object.freeze({}),
      errorsByRegime: Object.freeze({}),
    });
  }
}

// ---------------------------------------------------------------------------
// ASTRA market error categories
// ---------------------------------------------------------------------------

export interface MarketErrorCategories {
  readonly falseBullish: number;
  readonly falseBearish: number;
  readonly missedBullish: number;
  readonly missedBearish: number;
  readonly totalPredictions: number;
}
