/**
 * ASTRA 006G-G — Classification Metrics Engine
 *
 * Calculates classification evaluation metrics.
 *
 * Metrics computed:
 *   - Accuracy
 *   - Balanced accuracy
 *   - Precision (binary + macro)
 *   - Recall (binary + macro)
 *   - F1 (binary + macro)
 *   - Log loss
 *   - Brier score
 *   - Per-class precision, recall, F1, support
 *   - Class distribution
 *   - Confusion matrix
 *
 * IMPORTANT:
 *   Accuracy alone is NEVER sufficient for model approval.
 *   A model with 90% accuracy can be useless if 95% of data
 *   belongs to one class. Always use balanced metrics.
 */

import {
  ClassificationMetrics,
  ConfusionMatrix,
} from '../evaluation.types';

// ---------------------------------------------------------------------------
// Classification Metrics Engine
// ---------------------------------------------------------------------------

export class ClassificationMetricsEngine {
  /**
   * Calculate full classification metrics from actual vs predicted labels.
   *
   * @param actualLabels - Ground truth labels
   * @param predictedLabels - Model-predicted labels
   * @param probabilities - Per-sample probability vectors from the model
   */
  calculate(
    actualLabels: readonly number[],
    predictedLabels: readonly number[],
    probabilities: readonly (readonly number[])[],
  ): ClassificationMetrics {
    const n = actualLabels.length;

    if (n === 0) {
      return this.emptyMetrics();
    }

    // --- Discover classes ---
    const classSet = new Set<number>();
    for (const l of actualLabels) classSet.add(l);
    for (const l of predictedLabels) classSet.add(l);
    const classes = [...classSet].sort((a, b) => a - b);

    // --- Class distribution ---
    const classDistribution: Record<string, number> = {};
    for (const c of classes) {
      classDistribution[String(c)] = 0;
    }
    for (const l of actualLabels) {
      classDistribution[String(l)] = (classDistribution[String(l)] ?? 0) + 1;
    }

    // --- Confusion matrix ---
    const confusion = this.buildConfusionMatrix(
      actualLabels,
      predictedLabels,
      classes,
    );

    // --- Per-class metrics ---
    const perClassMetrics: Record<
      string,
      { precision: number; recall: number; f1: number; support: number }
    > = {};

    for (const c of classes) {
      const cStr = String(c);
      const tp = confusion.truePositives[cStr] ?? 0;
      const fp = confusion.falsePositives[cStr] ?? 0;
      const fn = confusion.falseNegatives[cStr] ?? 0;
      const support = classDistribution[cStr] ?? 0;

      const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
      const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f1 =
        precision + recall > 0
          ? (2 * precision * recall) / (precision + recall)
          : 0;

      perClassMetrics[cStr] = { precision, recall, f1, support };
    }

    // --- Overall accuracy ---
    let correct = 0;
    for (let i = 0; i < n; i++) {
      if (actualLabels[i] === predictedLabels[i]) correct++;
    }
    const accuracy = correct / n;

    // --- Balanced accuracy ---
    const balancedAccuracy = this.calculateBalancedAccuracy(
      classes,
      confusion,
      classDistribution,
    );

    // --- Binary / average metrics ---
    // If binary (2 classes), use the positive class (higher class value)
    // Otherwise, compute macro averages
    let precision: number;
    let recall: number;
    let f1: number;

    if (classes.length === 2) {
      const positiveClass = String(classes[classes.length - 1]);
      precision = perClassMetrics[positiveClass]?.precision ?? 0;
      recall = perClassMetrics[positiveClass]?.recall ?? 0;
      f1 = perClassMetrics[positiveClass]?.f1 ?? 0;
    } else {
      // Use macro average for non-binary
      const vals = Object.values(perClassMetrics);
      precision = vals.reduce((s, v) => s + v.precision, 0) / vals.length;
      recall = vals.reduce((s, v) => s + v.recall, 0) / vals.length;
      f1 = vals.reduce((s, v) => s + v.f1, 0) / vals.length;
    }

    // --- Macro averages ---
    const classValues = Object.values(perClassMetrics);
    const macroPrecision =
      classValues.reduce((s, v) => s + v.precision, 0) / classValues.length;
    const macroRecall =
      classValues.reduce((s, v) => s + v.recall, 0) / classValues.length;
    const macroF1 =
      classValues.reduce((s, v) => s + v.f1, 0) / classValues.length;

    // --- Log loss ---
    const logLoss = this.calculateLogLoss(
      actualLabels,
      probabilities,
      classes,
    );

    // --- Brier score ---
    const brierScore = this.calculateBrierScore(
      actualLabels,
      probabilities,
      classes,
    );

    return Object.freeze({
      accuracy,
      balancedAccuracy,
      precision,
      recall,
      f1,
      macroPrecision,
      macroRecall,
      macroF1,
      logLoss,
      brierScore,
      sampleCount: n,
      classDistribution: Object.freeze(classDistribution),
      perClassMetrics: Object.freeze(
        Object.fromEntries(
          Object.entries(perClassMetrics).map(([k, v]) => [
            k,
            Object.freeze(v),
          ]),
        ),
      ),
    });
  }

  // =========================================================================
  // Confusion Matrix
  // =========================================================================

  buildConfusionMatrix(
    actualLabels: readonly number[],
    predictedLabels: readonly number[],
    classes: readonly number[],
  ): ConfusionMatrix {
    const classCount = classes.length;
    const classIndex = new Map(classes.map((c, i) => [c, i]));

    // Build NxN matrix
    const matrix: number[][] = Array.from(
      { length: classCount },
      () => new Array(classCount).fill(0),
    );

    for (let i = 0; i < actualLabels.length; i++) {
      const actualIdx = classIndex.get(actualLabels[i]);
      const predictedIdx = classIndex.get(predictedLabels[i]);

      if (actualIdx !== undefined && predictedIdx !== undefined) {
        matrix[actualIdx][predictedIdx]++;
      }
    }

    // Derive TP, FP, TN, FN per class
    const truePositives: Record<string, number> = {};
    const falsePositives: Record<string, number> = {};
    const trueNegatives: Record<string, number> = {};
    const falseNegatives: Record<string, number> = {};

    for (let ci = 0; ci < classCount; ci++) {
      const cStr = String(classes[ci]);
      let tp = 0;
      let fp = 0;
      let fn = 0;
      let tn = 0;

      for (let i = 0; i < classCount; i++) {
        for (let j = 0; j < classCount; j++) {
          if (i === ci && j === ci) tp += matrix[i][j];
          else if (i !== ci && j === ci) fp += matrix[i][j];
          else if (i === ci && j !== ci) fn += matrix[i][j];
          else tn += matrix[i][j];
        }
      }

      truePositives[cStr] = tp;
      falsePositives[cStr] = fp;
      trueNegatives[cStr] = tn;
      falseNegatives[cStr] = fn;
    }

    return Object.freeze({
      classes: Object.freeze([...classes]),
      matrix: Object.freeze(matrix.map((r) => Object.freeze(r))),
      truePositives: Object.freeze(truePositives),
      falsePositives: Object.freeze(falsePositives),
      trueNegatives: Object.freeze(trueNegatives),
      falseNegatives: Object.freeze(falseNegatives),
    });
  }

  // =========================================================================
  // Balanced Accuracy
  // =========================================================================

  private calculateBalancedAccuracy(
    classes: readonly number[],
    confusion: ConfusionMatrix,
    classDistribution: Record<string, number>,
  ): number {
    let recallSum = 0;
    let classesWithSamples = 0;

    for (const c of classes) {
      const cStr = String(c);
      const support = classDistribution[cStr] ?? 0;

      if (support === 0) continue;

      const tp = confusion.truePositives[cStr] ?? 0;
      const fn = confusion.falseNegatives[cStr] ?? 0;
      const recall = tp + fn > 0 ? tp / (tp + fn) : 0;

      recallSum += recall;
      classesWithSamples++;
    }

    return classesWithSamples > 0 ? recallSum / classesWithSamples : 0;
  }

  // =========================================================================
  // Log Loss
  // =========================================================================

  private calculateLogLoss(
    actualLabels: readonly number[],
    probabilities: readonly (readonly number[])[],
    classes: readonly number[],
  ): number {
    if (
      probabilities.length === 0 ||
      probabilities.length !== actualLabels.length
    ) {
      return Infinity;
    }

    const classIndex = new Map(classes.map((c, i) => [c, i]));
    let totalLoss = 0;

    for (let i = 0; i < actualLabels.length; i++) {
      const actualIdx = classIndex.get(actualLabels[i]);

      if (actualIdx === undefined || !probabilities[i]) {
        totalLoss += -Math.log(1e-15);
        continue;
      }

      const prob = probabilities[i][actualIdx] ?? 1e-15;
      const clipped = Math.max(Math.min(prob, 1 - 1e-15), 1e-15);
      totalLoss += -Math.log(clipped);
    }

    return totalLoss / actualLabels.length;
  }

  // =========================================================================
  // Brier Score
  // =========================================================================

  private calculateBrierScore(
    actualLabels: readonly number[],
    probabilities: readonly (readonly number[])[],
    classes: readonly number[],
  ): number {
    if (
      probabilities.length === 0 ||
      probabilities.length !== actualLabels.length
    ) {
      return 1; // Worst possible
    }

    const classIndex = new Map(classes.map((c, i) => [c, i]));
    let totalBrier = 0;

    for (let i = 0; i < actualLabels.length; i++) {
      const probs = probabilities[i];
      if (!probs) {
        totalBrier += 1;
        continue;
      }

      for (let c = 0; c < classes.length; c++) {
        const actualIdx = classIndex.get(actualLabels[i]);
        const target = c === actualIdx ? 1 : 0;
        const predicted = probs[c] ?? 0;
        totalBrier += (predicted - target) ** 2;
      }
    }

    return totalBrier / actualLabels.length;
  }

  // =========================================================================
  // Empty metrics
  // =========================================================================

  private emptyMetrics(): ClassificationMetrics {
    return Object.freeze({
      accuracy: 0,
      balancedAccuracy: 0,
      precision: 0,
      recall: 0,
      f1: 0,
      macroPrecision: 0,
      macroRecall: 0,
      macroF1: 0,
      logLoss: Infinity,
      brierScore: 1,
      sampleCount: 0,
      classDistribution: Object.freeze({}),
      perClassMetrics: Object.freeze({}),
    });
  }
}
