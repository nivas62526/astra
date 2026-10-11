/**
 * ASTRA 006G-K/L/M — Segment Evaluation Engine
 *
 * Evaluates model performance across different segments:
 *   - K: Market Regimes (TRENDING, RANGING, HIGH_VOLATILITY, etc.)
 *   - L: Timeframes (1m, 5m, 15m, 1h, 4h, 1D)
 *   - M: Symbols / Assets (NIFTY, BANKNIFTY, etc.)
 *
 * This is a unified engine because the logic is identical:
 * group predictions by segment, calculate independent metrics per group,
 * enforce minimum sample requirements, and detect performance disparities.
 *
 * Example insight:
 *   Trending:  F1 = 0.82
 *   Ranging:   F1 = 0.61
 *   Transition: F1 = 0.42
 *
 * This is far more informative than:
 *   Overall F1 = 0.71
 *
 * The model may be acceptable overall but unsafe during regime transitions.
 *
 * Minimum sample requirements MUST be enforced before interpreting results.
 */

import {
  PredictionRecord,
  ClassificationMetrics,
  CalibrationResult,
  SegmentEvaluation,
  RegimeEvaluation,
  TimeframeEvaluation,
  SymbolEvaluation,
  EvaluationConfiguration,
} from '../evaluation.types';
import { ClassificationMetricsEngine } from './classification-metrics.engine';
import { CalibrationEngine } from './calibration.engine';

// ---------------------------------------------------------------------------
// Segment Evaluation Engine
// ---------------------------------------------------------------------------

export class SegmentEvaluationEngine {
  private readonly metricsEngine = new ClassificationMetricsEngine();
  private readonly calibrationEngine = new CalibrationEngine();

  // =========================================================================
  // 006G-K — Regime Evaluation
  // =========================================================================

  /**
   * Evaluate model performance per market regime.
   *
   * Market behavior changes — the model may excel in trending markets
   * but fail in ranging conditions or regime transitions.
   */
  evaluateByRegime(
    predictions: readonly PredictionRecord[],
    config: EvaluationConfiguration,
  ): RegimeEvaluation {
    const segments = this.evaluateBySegment(
      predictions,
      (p) => p.regime || 'UNKNOWN',
      config.minimumSamplesPerRegime,
      config,
    );

    // Regime stability: standard deviation of F1 across regimes with sufficient samples
    const sufficientSegments = segments.filter((s) => s.sufficient);
    const f1Values = sufficientSegments.map((s) => s.metrics.f1);
    const regimeStability =
      f1Values.length > 1 ? 1 - this.standardDeviation(f1Values) : 1;

    return Object.freeze({
      segments: Object.freeze(segments),
      regimeStability: Math.max(0, Math.min(1, regimeStability)),
    });
  }

  // =========================================================================
  // 006G-L — Timeframe Evaluation
  // =========================================================================

  /**
   * Evaluate model performance per timeframe.
   *
   * Only evaluates timeframes actually present in the dataset.
   * Do not mix incompatible timeframes into one meaningless score.
   */
  evaluateByTimeframe(
    predictions: readonly PredictionRecord[],
    config: EvaluationConfiguration,
  ): TimeframeEvaluation {
    const segments = this.evaluateBySegment(
      predictions,
      (p) => p.timeframe || 'UNKNOWN',
      config.minimumSamplesPerTimeframe,
      config,
    );

    return Object.freeze({
      segments: Object.freeze(segments),
    });
  }

  // =========================================================================
  // 006G-M — Symbol / Asset Evaluation
  // =========================================================================

  /**
   * Evaluate model performance per symbol.
   *
   * Detects cases like:
   *   "Model works on NIFTY but fails on BANKNIFTY"
   */
  evaluateBySymbol(
    predictions: readonly PredictionRecord[],
    config: EvaluationConfiguration,
  ): SymbolEvaluation {
    const segments = this.evaluateBySegment(
      predictions,
      (p) => p.symbol || 'UNKNOWN',
      config.minimumSamplesPerSymbol,
      config,
    );

    return Object.freeze({
      segments: Object.freeze(segments),
    });
  }

  // =========================================================================
  // Generic segment evaluation
  // =========================================================================

  private evaluateBySegment(
    predictions: readonly PredictionRecord[],
    segmentExtractor: (p: PredictionRecord) => string,
    minimumSamples: number,
    config: EvaluationConfiguration,
  ): SegmentEvaluation[] {
    // Group predictions by segment
    const groups = new Map<string, PredictionRecord[]>();

    for (const pred of predictions) {
      const segmentName = segmentExtractor(pred);
      if (!groups.has(segmentName)) {
        groups.set(segmentName, []);
      }
      groups.get(segmentName)!.push(pred);
    }

    // Evaluate each segment
    const segments: SegmentEvaluation[] = [];

    for (const [segmentName, segmentPreds] of groups) {
      const sufficient = segmentPreds.length >= minimumSamples;

      const actualLabels = segmentPreds.map((p) => p.actualLabel);
      const predictedLabels = segmentPreds.map((p) => p.predictedLabel);
      const probabilities = segmentPreds.map((p) => p.probabilities);

      // Calculate metrics
      const metrics = this.metricsEngine.calculate(
        actualLabels,
        predictedLabels,
        probabilities,
      );

      // Calculate calibration (only if sufficient samples)
      let calibration: CalibrationResult | null = null;

      if (sufficient && segmentPreds.length >= config.calibrationBins * 2) {
        calibration = this.calibrationEngine.analyze(
          actualLabels,
          predictedLabels,
          probabilities,
          config,
        );
      }

      // Coverage: fraction of predictions in this segment with high confidence
      const highConfidenceCount = segmentPreds.filter(
        (p) => p.modelScore >= 0.6,
      ).length;

      const coverage =
        segmentPreds.length > 0
          ? highConfidenceCount / segmentPreds.length
          : 0;

      segments.push(
        Object.freeze({
          segmentName,
          sampleCount: segmentPreds.length,
          metrics,
          calibration,
          coverage,
          sufficient,
        }),
      );
    }

    // Sort by segment name for deterministic output
    segments.sort((a, b) => a.segmentName.localeCompare(b.segmentName));

    return segments;
  }

  // =========================================================================
  // Statistical helper
  // =========================================================================

  private standardDeviation(values: readonly number[]): number {
    if (values.length < 2) return 0;
    const avg = values.reduce((s, v) => s + v, 0) / values.length;
    const sumSq = values.reduce((s, v) => s + (v - avg) ** 2, 0);
    return Math.sqrt(sumSq / (values.length - 1));
  }
}
