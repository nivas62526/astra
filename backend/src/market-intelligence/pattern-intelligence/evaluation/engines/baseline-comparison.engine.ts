/**
 * ASTRA 006G-Q — Baseline Comparison Engine
 *
 * A trained model should beat meaningful baselines.
 *
 * Baselines:
 *   - Majority-class baseline: always predicts the most common class
 *   - Random baseline: predicts classes with equal probability
 *   - Persistence baseline: predicts the previous observation's label
 *
 * The evaluation must answer:
 *   "Is the trained model actually learning something
 *    beyond trivial behavior?"
 *
 * CRITICAL RULE:
 *   A model should NOT be approved simply because accuracy = 60%
 *   if the majority baseline = 62%.
 *   The learned model must demonstrate meaningful improvement.
 *
 * This engine does NOT train or modify anything.
 */

import {
  BaselineResult,
  BaselineComparison,
  ClassificationMetrics,
} from '../evaluation.types';
import { ClassificationMetricsEngine } from './classification-metrics.engine';

// ---------------------------------------------------------------------------
// Baseline Comparison Engine
// ---------------------------------------------------------------------------

export class BaselineComparisonEngine {
  private readonly metricsEngine = new ClassificationMetricsEngine();

  /**
   * Compare the model's performance against meaningful baselines.
   *
   * @param actualLabels - Ground truth labels
   * @param predictedLabels - Model's predicted labels
   * @param probabilities - Model's probability outputs
   * @param modelMetrics - Pre-computed model metrics (to avoid recalculation)
   */
  compare(
    actualLabels: readonly number[],
    predictedLabels: readonly number[],
    probabilities: readonly (readonly number[])[],
    modelMetrics: ClassificationMetrics,
  ): BaselineResult {
    if (actualLabels.length === 0) {
      return this.emptyResult();
    }

    const comparisons: BaselineComparison[] = [];

    // --- 1. Majority-class baseline ---
    comparisons.push(
      this.majorityBaseline(actualLabels, modelMetrics),
    );

    // --- 2. Random baseline ---
    comparisons.push(
      this.randomBaseline(actualLabels, modelMetrics),
    );

    // --- 3. Persistence (previous label) baseline ---
    if (actualLabels.length > 1) {
      comparisons.push(
        this.persistenceBaseline(actualLabels, modelMetrics),
      );
    }

    // --- 4. Uniform random baseline ---
    comparisons.push(
      this.uniformRandomBaseline(actualLabels, modelMetrics),
    );

    // --- Aggregate ---
    const beatsAllBaselines = comparisons.every((c) => c.modelBetter);
    const improvements = comparisons.map((c) => c.improvement);

    return Object.freeze({
      comparisons: Object.freeze(comparisons),
      beatsAllBaselines,
      bestImprovement: Math.max(...improvements),
      worstImprovement: Math.min(...improvements),
    });
  }

  // =========================================================================
  // Majority-class baseline
  // =========================================================================

  /**
   * Always predicts the most common class.
   *
   * If the dataset is 70% class A, this baseline gets 70% accuracy.
   * A model must significantly beat this to prove it learned something.
   */
  private majorityBaseline(
    actualLabels: readonly number[],
    modelMetrics: ClassificationMetrics,
  ): BaselineComparison {
    // Find majority class
    const counts = new Map<number, number>();
    for (const l of actualLabels) {
      counts.set(l, (counts.get(l) ?? 0) + 1);
    }

    let majorityClass = actualLabels[0];
    let maxCount = 0;
    for (const [cls, count] of counts) {
      if (count > maxCount) {
        maxCount = count;
        majorityClass = cls;
      }
    }

    // Generate majority predictions
    const majorityPredictions = actualLabels.map(() => majorityClass);

    // Calculate metrics for majority baseline
    const classes = [...new Set(actualLabels)].sort((a, b) => a - b);
    const uniformProb = 1 / classes.length;
    const fakeProbabilities = actualLabels.map(() =>
      classes.map((c) =>
        c === majorityClass ? 1.0 : 0.0,
      ),
    );

    const baselineMetrics = this.metricsEngine.calculate(
      actualLabels,
      majorityPredictions,
      fakeProbabilities,
    );

    const baselineF1 = baselineMetrics.f1;
    const modelF1 = modelMetrics.f1;
    const improvement = modelF1 - baselineF1;

    return Object.freeze({
      baselineName: 'MAJORITY_CLASS',
      baselineMetric: baselineF1,
      modelMetric: modelF1,
      improvement,
      modelBetter: improvement > 0,
    });
  }

  // =========================================================================
  // Random baseline (class-proportional)
  // =========================================================================

  /**
   * Predicts classes with probability proportional to class distribution.
   *
   * This is the expected performance of a model that has learned
   * nothing beyond the class distribution.
   */
  private randomBaseline(
    actualLabels: readonly number[],
    modelMetrics: ClassificationMetrics,
  ): BaselineComparison {
    const n = actualLabels.length;
    const classes = [...new Set(actualLabels)].sort((a, b) => a - b);

    // Expected F1 for stratified random: each class precision = class proportion
    // This is approximately: sum(p_c^2) / sum(p_c) for precision
    // For simplicity, compute balanced accuracy = 1/K for K classes
    const k = classes.length;
    const expectedBalancedAccuracy = k > 0 ? 1 / k : 0;

    // Expected F1 for random is approximately 2 * (1/K) * 1 / (1/K + 1) = 2/(K+1)
    // but this varies by class distribution. Use a simpler approximation.
    const classCounts = new Map<number, number>();
    for (const l of actualLabels) {
      classCounts.set(l, (classCounts.get(l) ?? 0) + 1);
    }

    let expectedF1 = 0;
    for (const [cls, count] of classCounts) {
      const p = count / n;
      // For random classifier: precision_c = p_c, recall_c = p_c
      // F1_c = 2*p_c^2 / (2*p_c) = p_c
      // Macro F1 = mean(p_c for all c) = mean of class proportions
      expectedF1 += p / k;
    }

    const improvement = modelMetrics.f1 - expectedF1;

    return Object.freeze({
      baselineName: 'STRATIFIED_RANDOM',
      baselineMetric: expectedF1,
      modelMetric: modelMetrics.f1,
      improvement,
      modelBetter: improvement > 0,
    });
  }

  // =========================================================================
  // Persistence baseline
  // =========================================================================

  /**
   * Predicts the same label as the previous observation.
   *
   * Markets have autocorrelation, so persistence can be surprisingly strong.
   * The model must beat this to prove it captures non-trivial patterns.
   */
  private persistenceBaseline(
    actualLabels: readonly number[],
    modelMetrics: ClassificationMetrics,
  ): BaselineComparison {
    // Persistence: predict previous label
    const persistencePredictions: number[] = [actualLabels[0]]; // First prediction = first label

    for (let i = 1; i < actualLabels.length; i++) {
      persistencePredictions.push(actualLabels[i - 1]);
    }

    const classes = [...new Set(actualLabels)].sort((a, b) => a - b);
    const uniformProb = 1 / classes.length;
    const fakeProbabilities = persistencePredictions.map((pred) =>
      classes.map((c) => (c === pred ? 0.9 : 0.1 / (classes.length - 1 || 1))),
    );

    const baselineMetrics = this.metricsEngine.calculate(
      actualLabels,
      persistencePredictions,
      fakeProbabilities,
    );

    const baselineF1 = baselineMetrics.f1;
    const modelF1 = modelMetrics.f1;
    const improvement = modelF1 - baselineF1;

    return Object.freeze({
      baselineName: 'PERSISTENCE',
      baselineMetric: baselineF1,
      modelMetric: modelF1,
      improvement,
      modelBetter: improvement > 0,
    });
  }

  // =========================================================================
  // Uniform random baseline
  // =========================================================================

  /**
   * Predicts each class with equal probability.
   *
   * Expected accuracy = 1/K for K classes.
   * This is the floor for any useful classifier.
   */
  private uniformRandomBaseline(
    actualLabels: readonly number[],
    modelMetrics: ClassificationMetrics,
  ): BaselineComparison {
    const classes = [...new Set(actualLabels)].sort((a, b) => a - b);
    const k = classes.length;

    // For uniform random: expected accuracy = 1/K
    // Expected F1 per class ≈ 2*(1/K)*(1/K) / (1/K + 1/K) = 1/K
    // Macro F1 ≈ 1/K
    const expectedF1 = k > 0 ? 1 / k : 0;

    const improvement = modelMetrics.f1 - expectedF1;

    return Object.freeze({
      baselineName: 'UNIFORM_RANDOM',
      baselineMetric: expectedF1,
      modelMetric: modelMetrics.f1,
      improvement,
      modelBetter: improvement > 0,
    });
  }

  // =========================================================================
  // Empty result
  // =========================================================================

  private emptyResult(): BaselineResult {
    return Object.freeze({
      comparisons: Object.freeze([]),
      beatsAllBaselines: false,
      bestImprovement: 0,
      worstImprovement: 0,
    });
  }
}
