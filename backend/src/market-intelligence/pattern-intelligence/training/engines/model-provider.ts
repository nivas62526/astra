/**
 * ASTRA 006F-H — Model Provider Abstraction + Baseline Model
 *
 * Model provider interface that prevents ASTRA from coupling
 * to a single ML library.
 *
 * First model: Logistic Regression baseline.
 * Deterministic, interpretable, fast, reproducible, suitable for
 * 55-dimensional structured features.
 */

import { TrainingDiagnostics } from '../training.types';

// ---------------------------------------------------------------------------
// Model Provider interface
// ---------------------------------------------------------------------------

export interface ModelProvider {
  /**
   * Fit the model on training data.
   */
  fit(
    features: readonly (readonly number[])[],
    labels: readonly number[],
    config: ModelFitConfig,
  ): ModelFitResult;

  /**
   * Predict using fitted model.
   */
  predict(
    features: readonly (readonly number[])[],
  ): readonly number[];

  /**
   * Predict probabilities (if supported).
   */
  predictProbabilities(
    features: readonly (readonly number[])[],
  ): readonly (readonly number[])[];

  /**
   * Serialize model to a JSON-safe object.
   */
  serialize(): Readonly<Record<string, unknown>>;

  /**
   * Deserialize from a saved object.
   */
  deserialize(
    data: Readonly<Record<string, unknown>>,
  ): void;

  /**
   * Return metadata about the fitted model.
   */
  getMetadata(): ModelProviderMetadata;
}

export interface ModelFitConfig {
  readonly seed: number;
  readonly maxIterations: number;
  readonly convergenceThreshold: number;
  readonly regularizationStrength: number;
  readonly classWeights: Readonly<Record<number, number>> | null;
}

export interface ModelFitResult {
  readonly converged: boolean;
  readonly iterations: number;
  readonly finalObjective: number;
  readonly durationMs: number;
}

export interface ModelProviderMetadata {
  readonly family: string;
  readonly algorithm: string;
  readonly featureCount: number;
  readonly classCount: number;
  readonly fitted: boolean;
}

// ---------------------------------------------------------------------------
// Logistic Regression Baseline — pure TypeScript
// ---------------------------------------------------------------------------

/**
 * Multinomial logistic regression via gradient descent.
 *
 * This is intentionally a minimal, self-contained implementation.
 * It ensures:
 *   - Deterministic behavior (no external library randomness)
 *   - Full reproducibility from seed
 *   - Easy serialization
 *   - Sufficient for "is there learnable signal?" baseline
 */
export class LogisticRegressionProvider implements ModelProvider {
  private weights: number[][] = [];
  private biases: number[] = [];
  private classes: number[] = [];
  private featureCount = 0;
  private isFitted = false;

  fit(
    features: readonly (readonly number[])[],
    labels: readonly number[],
    config: ModelFitConfig,
  ): ModelFitResult {
    const startTime = Date.now();
    const n = features.length;

    if (n === 0) {
      return {
        converged: false,
        iterations: 0,
        finalObjective: Infinity,
        durationMs: 0,
      };
    }

    this.featureCount = features[0].length;
    this.classes = [...new Set(labels)].sort((a, b) => a - b);
    const classCount = this.classes.length;
    const classMap = new Map(
      this.classes.map((c, i) => [c, i]),
    );

    // Initialize weights deterministically using seed
    const rng = this.createRng(config.seed);
    this.weights = Array.from({ length: classCount }, () =>
      Array.from(
        { length: this.featureCount },
        () => (rng() - 0.5) * 0.01,
      ),
    );
    this.biases = new Array(classCount).fill(0);

    // Class weights
    const classWeightArr = this.classes.map((c) =>
      config.classWeights?.[c] ?? 1.0,
    );

    // Gradient descent
    const lr = 0.01;
    const reg = config.regularizationStrength;
    let prevObjective = Infinity;
    let iterations = 0;
    let converged = false;
    let finalObjective = Infinity;

    for (
      let iter = 0;
      iter < config.maxIterations;
      iter++
    ) {
      iterations = iter + 1;

      // Forward pass + compute gradients
      const gradW = Array.from({ length: classCount }, () =>
        new Array(this.featureCount).fill(0),
      );
      const gradB = new Array(classCount).fill(0);
      let objective = 0;

      for (let i = 0; i < n; i++) {
        const probs = this.softmax(features[i]);
        const y = classMap.get(labels[i]) ?? 0;
        const sampleWeight = classWeightArr[y];

        for (let c = 0; c < classCount; c++) {
          const error =
            (probs[c] - (c === y ? 1 : 0)) * sampleWeight;

          for (let f = 0; f < this.featureCount; f++) {
            gradW[c][f] += error * features[i][f];
          }
          gradB[c] += error;
        }

        // Cross-entropy loss
        objective -=
          sampleWeight *
          Math.log(Math.max(probs[y], 1e-15));
      }

      objective /= n;

      // L2 regularization
      for (let c = 0; c < classCount; c++) {
        for (let f = 0; f < this.featureCount; f++) {
          objective +=
            (reg / (2 * n)) * this.weights[c][f] ** 2;
        }
      }

      finalObjective = objective;

      // Update weights
      for (let c = 0; c < classCount; c++) {
        for (let f = 0; f < this.featureCount; f++) {
          this.weights[c][f] -=
            lr *
            (gradW[c][f] / n +
              (reg / n) * this.weights[c][f]);
        }
        this.biases[c] -= lr * (gradB[c] / n);
      }

      // Convergence check
      if (
        Math.abs(prevObjective - objective) <
        config.convergenceThreshold
      ) {
        converged = true;
        break;
      }

      prevObjective = objective;
    }

    this.isFitted = true;

    return {
      converged,
      iterations,
      finalObjective,
      durationMs: Date.now() - startTime,
    };
  }

  predict(
    features: readonly (readonly number[])[],
  ): readonly number[] {
    return features.map((row) => {
      const probs = this.softmax(row);
      const maxIdx = probs.indexOf(Math.max(...probs));
      return this.classes[maxIdx];
    });
  }

  predictProbabilities(
    features: readonly (readonly number[])[],
  ): readonly (readonly number[])[] {
    return features.map((row) => this.softmax(row));
  }

  serialize(): Readonly<Record<string, unknown>> {
    return Object.freeze({
      weights: this.weights.map((r) => [...r]),
      biases: [...this.biases],
      classes: [...this.classes],
      featureCount: this.featureCount,
      fitted: this.isFitted,
    });
  }

  deserialize(
    data: Readonly<Record<string, unknown>>,
  ): void {
    this.weights = (data['weights'] as number[][]).map((r) => [
      ...r,
    ]);
    this.biases = [...(data['biases'] as number[])];
    this.classes = [...(data['classes'] as number[])];
    this.featureCount = data['featureCount'] as number;
    this.isFitted = data['fitted'] as boolean;
  }

  getMetadata(): ModelProviderMetadata {
    return {
      family: 'LINEAR',
      algorithm: 'LOGISTIC_REGRESSION',
      featureCount: this.featureCount,
      classCount: this.classes.length,
      fitted: this.isFitted,
    };
  }

  // =========================================================================
  // Internal
  // =========================================================================

  private softmax(features: readonly number[]): number[] {
    const logits = this.weights.map((w, c) => {
      let sum = this.biases[c];
      for (let f = 0; f < features.length; f++) {
        sum += w[f] * features[f];
      }
      return sum;
    });

    const maxLogit = Math.max(...logits);
    const exps = logits.map((l) => Math.exp(l - maxLogit));
    const sumExps = exps.reduce((s, e) => s + e, 0);

    return exps.map((e) => e / sumExps);
  }

  /**
   * Simple seeded PRNG (mulberry32).
   * Deterministic from seed.
   */
  private createRng(seed: number): () => number {
    let s = seed | 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}
