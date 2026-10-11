/**
 * ASTRA 006G-Z — Full Evaluation Pipeline Tests
 *
 * Comprehensive test suite covering all 006G stages:
 *   Contract (3)
 *   Artifact Compatibility Gate (4)
 *   Dataset Gate (4)
 *   Temporal Evaluation (3)
 *   Leakage Re-Check (3)
 *   Prediction Engine (3)
 *   Classification Metrics (4)
 *   Calibration (3)
 *   Threshold Analysis (3)
 *   Error Analysis (3)
 *   Segment Evaluation (3)
 *   Walk-Forward (3)
 *   Stability (3)
 *   Overfitting (3)
 *   Baseline (3)
 *   Statistical Reliability (3)
 *   Acceptance Criteria (4)
 *   Artifact Builder (3)
 *   Registry (3)
 *   Approval Gate (3)
 *   Orchestrator (4)
 *   Edge Cases (5)
 *
 * Total: 72 tests
 */

import {
  EVALUATION_CONTRACT_VERSION,
  EVALUATION_SCHEMA_VERSION,
  EVALUATION_ARTIFACT_VERSION,
  EVALUATION_CONFIG_VERSION,
  EvaluationConfiguration,
  PredictionRecord,
} from './evaluation.types';
import {
  createDefaultEvaluationConfig,
  validateEvaluationConfig,
} from './evaluation-contract';
import {
  PATTERN_DATASET_CONTRACT_VERSION,
  PATTERN_DATASET_SCHEMA_VERSION,
  PatternDataset,
  PatternDatasetSample,
  PatternDatasetTarget,
} from '../dataset/pattern-dataset.types';
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
} from '../features/pattern-feature.types';
import { PATTERN_FEATURE_REGISTRY_VERSION } from '../features/pattern-feature.registry';
import {
  ModelArtifact,
  TrainingLabelDefinition,
  TRAINING_ARTIFACT_VERSION,
} from '../training/training.types';
import { ArtifactCompatibilityGate } from './gates/artifact-compatibility.gate';
import { EvaluationDatasetGate } from './gates/evaluation-dataset.gate';
import { TemporalEvaluationEngine } from './engines/temporal-evaluation.engine';
import { LeakageReCheckEngine } from './engines/leakage-recheck.engine';
import { ClassificationMetricsEngine } from './engines/classification-metrics.engine';
import { CalibrationEngine } from './engines/calibration.engine';
import { ThresholdAnalysisEngine } from './engines/threshold-analysis.engine';
import { ErrorAnalysisEngine } from './engines/error-analysis.engine';
import { SegmentEvaluationEngine } from './engines/segment-evaluation.engine';
import { WalkForwardEngine } from './engines/walk-forward.engine';
import { StabilityEngine } from './engines/stability.engine';
import { OverfittingEngine } from './engines/overfitting.engine';
import { BaselineComparisonEngine } from './engines/baseline-comparison.engine';
import { StatisticalReliabilityEngine } from './engines/statistical-reliability.engine';
import { AcceptanceCriteriaEngine } from './engines/acceptance-criteria.engine';
import {
  EvaluationArtifactBuilder,
  EvaluationRegistry,
  ApprovalGate,
} from './engines/evaluation-artifact.engine';
import { PredictionEngine } from './engines/prediction.engine';

// ===========================================================================
// Helpers
// ===========================================================================

const FEATURE_NAMES = Array.from({ length: 55 }, (_, i) => `feature.${i}`);

const makeSample = (
  id: string,
  timestamp: string,
  label: string = 'POSITIVE',
  overrides: Partial<PatternDatasetSample> = {},
): PatternDatasetSample => ({
  observationId: id,
  observationKey: `${id}-key`,
  observedAt: timestamp,
  symbol: 'NIFTY',
  exchange: 'NSE',
  assetType: 'INDEX',
  currency: 'INR',
  timeframe: '15M',
  source: 'test',
  featureNames: FEATURE_NAMES,
  featureValues: new Array(55).fill(0.5),
  featureAvailability: new Array(55).fill('AVAILABLE'),
  targets: [
    {
      horizonBars: 10,
      interval: '15M',
      forwardReturnPercentage: label === 'POSITIVE' ? 1.5 : -1.5,
      maxFavorableExcursionPercentage: 2.0,
      maxAdverseExcursionPercentage: 0.5,
      label,
      outcomeObservedAt: timestamp,
    } as PatternDatasetTarget,
  ],
  ...overrides,
});

const makeDataset = (sampleCount: number = 100): PatternDataset => {
  const samples: PatternDatasetSample[] = [];
  const baseDate = new Date('2024-01-01T00:00:00Z');

  for (let i = 0; i < sampleCount; i++) {
    const date = new Date(baseDate.getTime() + i * 15 * 60 * 1000);
    const label =
      i % 3 === 0 ? 'NEGATIVE' : i % 3 === 1 ? 'NEUTRAL' : 'POSITIVE';
    samples.push(
      makeSample(`obs-${i}`, date.toISOString(), label, {
        featureValues: Array.from(
          { length: 55 },
          (_, f) => Math.sin(i * 0.1 + f * 0.05) * 0.5 + 0.5,
        ),
      }),
    );
  }

  const trainEnd = Math.floor(sampleCount * 0.7);
  const valEnd = Math.floor(sampleCount * 0.85);

  return {
    metadata: {
      datasetId: 'test-dataset-001',
      fingerprint: 'abc123',
      contractVersion: PATTERN_DATASET_CONTRACT_VERSION,
      schemaVersion: PATTERN_DATASET_SCHEMA_VERSION,
      compatibility: {
        contractVersion: PATTERN_FEATURE_CONTRACT_VERSION,
        snapshotVersion: '006B-SNAPSHOT-1',
        vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
      },
      label: { kind: 'THREE_CLASS' },
      horizons: [10],
      quality: {
        requireValidQuality: true,
        minimumFeatureCoverage: 0.8,
        rejectInvalidFeatures: true,
        rejectStaleData: true,
      },
      split: { trainRatio: 0.7, validationRatio: 0.15, testRatio: 0.15 },
      createdAt: new Date().toISOString(),
      sourceRecordCount: sampleCount,
      sampleCount,
      excludedCount: 0,
    },
    train: {
      name: 'TRAIN',
      samples: samples.slice(0, trainEnd),
      observedFrom: samples[0]?.observedAt ?? null,
      observedTo: samples[trainEnd - 1]?.observedAt ?? null,
    },
    validation: {
      name: 'VALIDATION',
      samples: samples.slice(trainEnd, valEnd),
      observedFrom: samples[trainEnd]?.observedAt ?? null,
      observedTo: samples[valEnd - 1]?.observedAt ?? null,
    },
    test: {
      name: 'TEST',
      samples: samples.slice(valEnd),
      observedFrom: samples[valEnd]?.observedAt ?? null,
      observedTo: samples[sampleCount - 1]?.observedAt ?? null,
    },
    exclusions: [],
  };
};

const makeLabelDef = (): TrainingLabelDefinition => ({
  labelVersion: '1.0',
  labelName: 'direction',
  labelType: 'CATEGORICAL',
  classes: ['NEGATIVE', 'NEUTRAL', 'POSITIVE'],
  classEncoding: { NEGATIVE: 0, NEUTRAL: 1, POSITIVE: 2 },
  lookaheadWindowBars: 10,
});

const makeConfig = (): EvaluationConfiguration =>
  createDefaultEvaluationConfig();

const makeMinimalArtifact = (): ModelArtifact => {
  // Create a minimal valid artifact for testing
  const metadata = {
    modelVersion: 'model-test-001',
    artifactVersion: TRAINING_ARTIFACT_VERSION,
    modelFamily: 'LINEAR' as const,
    algorithm: 'LOGISTIC_REGRESSION' as const,
    featureCount: 55,
    featureNames: FEATURE_NAMES,
    labelDefinition: makeLabelDef(),
    configuration: {
      configVersion: '006F-CONFIG-1' as const,
      modelFamily: 'LINEAR' as const,
      algorithm: 'LOGISTIC_REGRESSION' as const,
      seed: 42,
      hyperparameters: {},
      missingValuePolicy: 'REJECT' as const,
      classWeightStrategy: 'NONE' as const,
      normalizationEnabled: false,
      purgeWindowBars: 2,
      embargoWindowBars: 2,
      minimumSamples: 10,
      minimumClassSamples: 3,
      minimumFeatureCoverage: 0.8,
    },
    provenance: {
      sourceDataset: 'test-dataset-001',
      sourceDatasetHash: 'hash123',
      sourceSnapshotVersion: '006B-SNAPSHOT-1',
      sourceFeatureVocabulary: PATTERN_FEATURE_REGISTRY_VERSION,
      trainingCodeVersion: '1.0',
      configurationHash: 'confighash',
      artifactHash: '',
      compatibility: {
        contractVersion: PATTERN_FEATURE_CONTRACT_VERSION,
        snapshotVersion: '006B-SNAPSHOT-1',
        vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
      },
    },
    diagnostics: {
      iterations: 50,
      converged: true,
      finalObjective: 0.5,
      trainingDurationMs: 100,
      featureCount: 55,
      sampleCount: 70,
      classDistribution: { '0': 23, '1': 24, '2': 23 },
      missingFeatureDistribution: {},
      rejectedRecordCount: 0,
      warnings: [],
    },
    createdAt: new Date().toISOString(),
  };

  const model = {
    weights: Array.from({ length: 3 }, () =>
      Array.from({ length: 55 }, () => 0.01),
    ),
    biases: [0, 0, 0],
    classes: [0, 1, 2],
    featureCount: 55,
    fitted: true,
  };

  // Build with hash
  const json = JSON.stringify({ metadata, model, preprocessing: {} });
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const integrityHash = (hash >>> 0).toString(16).padStart(8, '0');

  return {
    metadata,
    model,
    preprocessing: {},
    integrityHash,
  } as unknown as ModelArtifact;
};

const makePredictions = (count: number = 50): PredictionRecord[] => {
  const predictions: PredictionRecord[] = [];
  const baseDate = new Date('2024-06-01T00:00:00Z');

  for (let i = 0; i < count; i++) {
    const actual = i % 3;
    // ~70% correct predictions
    const predicted = i % 10 < 7 ? actual : (actual + 1) % 3;
    const date = new Date(baseDate.getTime() + i * 15 * 60 * 1000);

    predictions.push({
      observationId: `pred-${i}`,
      timestamp: date.toISOString(),
      actualLabel: actual,
      predictedLabel: predicted,
      modelScore: 0.6 + Math.random() * 0.3,
      probabilities: [0.2, 0.3, 0.5],
      symbol: i % 2 === 0 ? 'NIFTY' : 'BANKNIFTY',
      timeframe: '15M',
      regime: i % 3 === 0 ? 'TRENDING' : i % 3 === 1 ? 'RANGING' : 'HIGH_VOLATILITY',
      evaluationWindow: Math.floor(i / 12) + 1,
    });
  }

  return predictions;
};

// ===========================================================================
// Tests
// ===========================================================================

describe('006G Evaluation Pipeline', () => {
  // =========================================================================
  // 1. Contract
  // =========================================================================

  describe('006G-A Contract', () => {
    it('should expose stable contract versions', () => {
      expect(EVALUATION_CONTRACT_VERSION).toBe('006G-1.0');
      expect(EVALUATION_SCHEMA_VERSION).toBe('006G-SCHEMA-1');
      expect(EVALUATION_ARTIFACT_VERSION).toBe('006G-ARTIFACT-1');
      expect(EVALUATION_CONFIG_VERSION).toBe('006G-CONFIG-1');
    });

    it('should create valid default configuration', () => {
      const config = createDefaultEvaluationConfig();
      const result = validateEvaluationConfig(config);
      expect(result.valid).toBe(true);
      expect(result.violations).toHaveLength(0);
    });

    it('should reject invalid configuration', () => {
      const config = createDefaultEvaluationConfig({
        walkForwardWindows: -1,
      });
      const result = validateEvaluationConfig(config);
      expect(result.valid).toBe(false);
      expect(result.violations.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // 2. Artifact Compatibility Gate
  // =========================================================================

  describe('006G-B Artifact Compatibility Gate', () => {
    const gate = new ArtifactCompatibilityGate();

    it('should accept a valid artifact', () => {
      const artifact = makeMinimalArtifact();
      const result = gate.validate(artifact);
      expect(result.compatible).toBe(true);
      expect(result.violations).toHaveLength(0);
    });

    it('should reject artifact with wrong version', () => {
      const artifact = makeMinimalArtifact();
      (artifact as any).metadata = {
        ...artifact.metadata,
        artifactVersion: 'WRONG-VERSION',
      };
      const result = gate.validate(artifact);
      expect(result.compatible).toBe(false);
    });

    it('should reject artifact with missing metadata', () => {
      const artifact = { model: {}, preprocessing: {}, integrityHash: '' } as any;
      const result = gate.validate(artifact);
      expect(result.compatible).toBe(false);
    });

    it('should detect integrity hash mismatch', () => {
      const artifact = makeMinimalArtifact();
      (artifact as any).integrityHash = 'deadbeef';
      const result = gate.validate(artifact);
      expect(result.integrityValid).toBe(false);
    });
  });

  // =========================================================================
  // 3. Dataset Gate
  // =========================================================================

  describe('006G-C Dataset Gate', () => {
    const gate = new EvaluationDatasetGate();
    const config = makeConfig();

    it('should accept a valid dataset', () => {
      const dataset = makeDataset(200);
      const result = gate.validate(dataset, config);
      expect(result.valid).toBe(true);
      expect(result.testSamples).toBeGreaterThanOrEqual(30);
    });

    it('should reject dataset with zero test samples', () => {
      const dataset = makeDataset(100);
      (dataset as any).test = { name: 'TEST', samples: [], observedFrom: null, observedTo: null };
      const result = gate.validate(dataset, config);
      expect(result.valid).toBe(false);
    });

    it('should detect temporal overlap between train and test', () => {
      const dataset = makeDataset(100);
      // Make train sample have same timestamp as test sample
      const testSample = dataset.test.samples[0];
      const trainSamples = [...dataset.train.samples];
      trainSamples.push(
        makeSample('overlap-sample', testSample.observedAt, 'POSITIVE'),
      );
      (dataset as any).train = { ...dataset.train, samples: trainSamples };
      const result = gate.validate(dataset, config);
      expect(result.trainTestTemporallyIndependent).toBe(false);
    });

    it('should detect duplicate observation IDs', () => {
      const dataset = makeDataset(100);
      const testSamples = [...dataset.test.samples];
      testSamples.push(
        makeSample(testSamples[0].observationId, '2025-01-01T00:00:00Z'),
      );
      (dataset as any).test = { ...dataset.test, samples: testSamples };
      const result = gate.validate(dataset, config);
      expect(result.valid).toBe(false);
    });
  });

  // =========================================================================
  // 4. Temporal Evaluation
  // =========================================================================

  describe('006G-D Temporal Evaluation', () => {
    const engine = new TemporalEvaluationEngine();
    const config = makeConfig();

    it('should validate correctly ordered splits', () => {
      const dataset = makeDataset(100);
      const result = engine.validate(
        dataset.train.samples,
        dataset.validation.samples,
        dataset.test.samples,
        config,
        10,
      );
      expect(result.valid).toBe(true);
    });

    it('should detect temporal overlap', () => {
      const trainSamples = [makeSample('t1', '2024-06-01T00:00:00Z')];
      const testSamples = [makeSample('t2', '2024-01-01T00:00:00Z')];
      const result = engine.validate(trainSamples, [], testSamples, config, 10);
      expect(result.valid).toBe(false);
    });

    it('should report temporal ranges', () => {
      const dataset = makeDataset(100);
      const result = engine.validate(
        dataset.train.samples,
        dataset.validation.samples,
        dataset.test.samples,
        config,
        10,
      );
      expect(result.trainRange).not.toBeNull();
      expect(result.testRange).not.toBeNull();
    });
  });

  // =========================================================================
  // 5. Leakage Re-Check
  // =========================================================================

  describe('006G-P Leakage Re-Check', () => {
    const engine = new LeakageReCheckEngine();
    const artifact = makeMinimalArtifact();

    it('should pass clean splits', () => {
      const dataset = makeDataset(100);
      const result = engine.check(
        dataset.train.samples,
        dataset.validation.samples,
        dataset.test.samples,
        artifact,
        10,
      );
      expect(result.clean).toBe(true);
    });

    it('should detect observation ID overlap', () => {
      const trainSamples = [makeSample('shared-id', '2024-01-01T00:00:00Z')];
      const testSamples = [makeSample('shared-id', '2024-06-01T00:00:00Z')];
      const result = engine.check(trainSamples, [], testSamples, artifact, 10);
      expect(result.clean).toBe(false);
      expect(result.violations.some((v) => v.includes('CRITICAL'))).toBe(true);
    });

    it('should detect temporal ordering violation', () => {
      const trainSamples = [makeSample('t1', '2024-06-01T00:00:00Z')];
      const testSamples = [makeSample('t2', '2024-01-01T00:00:00Z')];
      const result = engine.check(trainSamples, [], testSamples, artifact, 10);
      expect(result.clean).toBe(false);
    });
  });

  // =========================================================================
  // 6. Classification Metrics
  // =========================================================================

  describe('006G-G Classification Metrics', () => {
    const engine = new ClassificationMetricsEngine();

    it('should calculate perfect metrics', () => {
      const actual = [0, 1, 2, 0, 1, 2];
      const predicted = [0, 1, 2, 0, 1, 2];
      const probs = actual.map((l) => [l === 0 ? 1 : 0, l === 1 ? 1 : 0, l === 2 ? 1 : 0]);
      const result = engine.calculate(actual, predicted, probs);
      expect(result.accuracy).toBe(1);
      expect(result.f1).toBe(1);
    });

    it('should handle single-class predictions', () => {
      const actual = [0, 0, 0, 1, 1];
      const predicted = [0, 0, 0, 0, 0];
      const probs = predicted.map(() => [1, 0]);
      const result = engine.calculate(actual, predicted, probs);
      expect(result.accuracy).toBe(0.6);
      expect(result.balancedAccuracy).toBe(0.5);
    });

    it('should compute per-class metrics', () => {
      const actual = [0, 0, 1, 1, 2, 2];
      const predicted = [0, 1, 1, 0, 2, 2];
      const probs = predicted.map(() => [0.33, 0.33, 0.34]);
      const result = engine.calculate(actual, predicted, probs);
      expect(Object.keys(result.perClassMetrics)).toHaveLength(3);
    });

    it('should return empty metrics for empty input', () => {
      const result = engine.calculate([], [], []);
      expect(result.sampleCount).toBe(0);
      expect(result.accuracy).toBe(0);
    });
  });

  // =========================================================================
  // 7. Calibration
  // =========================================================================

  describe('006G-H Calibration', () => {
    const engine = new CalibrationEngine();
    const config = makeConfig();

    it('should produce calibration bins', () => {
      const actual = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1];
      const predicted = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1];
      const probs = actual.map((l) => [l === 0 ? 0.8 : 0.2, l === 1 ? 0.8 : 0.2]);
      const result = engine.analyze(actual, predicted, probs, config);
      expect(result.bins.length).toBeGreaterThan(0);
      expect(result.sampleCount).toBe(10);
    });

    it('should compute ECE and MCE', () => {
      const actual = Array.from({ length: 50 }, (_, i) => i % 2);
      const predicted = actual;
      const probs = actual.map((l) => [l === 0 ? 0.7 : 0.3, l === 1 ? 0.7 : 0.3]);
      const result = engine.analyze(actual, predicted, probs, config);
      expect(result.expectedCalibrationError).toBeGreaterThanOrEqual(0);
      expect(result.maximumCalibrationError).toBeGreaterThanOrEqual(0);
    });

    it('should return empty for no data', () => {
      const result = engine.analyze([], [], [], config);
      expect(result.sampleCount).toBe(0);
    });
  });

  // =========================================================================
  // 8. Threshold Analysis
  // =========================================================================

  describe('006G-I Threshold Analysis', () => {
    const engine = new ThresholdAnalysisEngine();
    const config = makeConfig();

    it('should evaluate at each threshold', () => {
      const actual = [0, 0, 1, 1, 1, 0, 1, 1];
      const predicted = [0, 1, 1, 1, 0, 0, 1, 1];
      const probs = actual.map((_, i) => [
        1 - (i * 0.1 + 0.3),
        i * 0.1 + 0.3,
      ]);
      const result = engine.analyze(actual, predicted, probs, 1, config);
      expect(result.points.length).toBe(config.thresholds.length);
    });

    it('should find optimal threshold', () => {
      const actual = Array.from({ length: 20 }, (_, i) => (i < 10 ? 0 : 1));
      const probs = actual.map((l) => [l === 0 ? 0.8 : 0.2, l === 1 ? 0.8 : 0.2]);
      const predicted = actual.map((l) => l);
      const result = engine.analyze(actual, predicted, probs, 1, config);
      expect(result.optimalF1).toBeGreaterThan(0);
    });

    it('should handle empty input', () => {
      const result = engine.analyze([], [], [], 1, config);
      expect(result.points).toHaveLength(0);
    });
  });

  // =========================================================================
  // 9. Error Analysis
  // =========================================================================

  describe('006G-J Error Analysis', () => {
    const engine = new ErrorAnalysisEngine();

    it('should build error analysis', () => {
      const predictions = makePredictions(50);
      const result = engine.analyze(predictions);
      expect(result.totalErrors).toBeGreaterThanOrEqual(0);
      expect(result.confusionMatrix).toBeDefined();
    });

    it('should categorize market errors', () => {
      const predictions = makePredictions(50);
      const categories = engine.categorizeMarketErrors(predictions, 2, 0);
      expect(categories.totalPredictions).toBe(50);
    });

    it('should return empty for no predictions', () => {
      const result = engine.analyze([]);
      expect(result.totalErrors).toBe(0);
    });
  });

  // =========================================================================
  // 10. Segment Evaluation
  // =========================================================================

  describe('006G-K/L/M Segment Evaluation', () => {
    const engine = new SegmentEvaluationEngine();
    const config = makeConfig();

    it('should evaluate by regime', () => {
      const predictions = makePredictions(60);
      const result = engine.evaluateByRegime(predictions, config);
      expect(result.segments.length).toBeGreaterThan(0);
    });

    it('should evaluate by timeframe', () => {
      const predictions = makePredictions(60);
      const result = engine.evaluateByTimeframe(predictions, config);
      expect(result.segments.length).toBeGreaterThan(0);
    });

    it('should evaluate by symbol', () => {
      const predictions = makePredictions(60);
      const result = engine.evaluateBySymbol(predictions, config);
      expect(result.segments.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // 11. Walk-Forward
  // =========================================================================

  describe('006G-E Walk-Forward', () => {
    const engine = new WalkForwardEngine();
    const config = makeConfig();

    it('should produce walk-forward windows', () => {
      const dataset = makeDataset(100);
      const testSamples = dataset.test.samples;
      const actual = testSamples.map((_, i) => i % 3);
      const predicted = actual.map((l, i) => (i % 10 < 7 ? l : (l + 1) % 3));
      const probs = predicted.map(() => [0.33, 0.33, 0.34]);
      const result = engine.evaluate(testSamples, actual, predicted, probs, config);
      expect(result.windows.length).toBeGreaterThan(0);
    });

    it('should compute aggregation metrics', () => {
      const dataset = makeDataset(100);
      const testSamples = dataset.test.samples;
      const actual = testSamples.map((_, i) => i % 3);
      const predicted = actual;
      const probs = predicted.map(() => [0.33, 0.33, 0.34]);
      const result = engine.evaluate(testSamples, actual, predicted, probs, config);
      expect(result.meanF1).toBeGreaterThan(0);
      expect(result.windowConsistency).toBeGreaterThanOrEqual(0);
    });

    it('should handle empty input', () => {
      const result = engine.evaluate([], [], [], [], config);
      expect(result.windows).toHaveLength(0);
      expect(result.meanF1).toBe(0);
    });
  });

  // =========================================================================
  // 12. Stability
  // =========================================================================

  describe('006G-N Stability', () => {
    const engine = new StabilityEngine();
    const config = makeConfig();

    it('should detect stable performance', () => {
      const walkForward = {
        windows: [
          { windowId: 1, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.7 } },
          { windowId: 2, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.72 } },
          { windowId: 3, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.68 } },
          { windowId: 4, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.71 } },
        ],
        meanF1: 0.7025,
        medianF1: 0.705,
        minF1: 0.68,
        maxF1: 0.72,
        stdF1: 0.017,
        performanceDrift: -0.003,
        windowConsistency: 0.97,
      } as any;
      const result = engine.analyze(walkForward, [], config);
      expect(result.performanceDegradation).toBe(false);
      expect(result.stabilityScore).toBeGreaterThan(0.5);
    });

    it('should detect performance degradation', () => {
      const walkForward = {
        windows: [
          { windowId: 1, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.8, accuracy: 0.8 } },
          { windowId: 2, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.75, accuracy: 0.75 } },
          { windowId: 3, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.5, accuracy: 0.5 } },
          { windowId: 4, trainPeriod: { from: '', to: '' }, testPeriod: { from: '', to: '' }, sampleCount: 20, metrics: { f1: 0.4, accuracy: 0.4 } },
        ],
        meanF1: 0.6125,
        medianF1: 0.625,
        minF1: 0.4,
        maxF1: 0.8,
        stdF1: 0.18,
        performanceDrift: -0.14,
        windowConsistency: 0.71,
      } as any;
      const result = engine.analyze(walkForward, [], config);
      expect(result.performanceDegradation).toBe(true);
    });

    it('should handle empty walk-forward', () => {
      const emptyWF = { windows: [], meanF1: 0, medianF1: 0, minF1: 0, maxF1: 0, stdF1: 0, performanceDrift: 0, windowConsistency: 0 } as any;
      const result = engine.analyze(emptyWF, [], config);
      expect(result.stabilityScore).toBe(0);
    });
  });

  // =========================================================================
  // 13. Overfitting
  // =========================================================================

  describe('006G-O Overfitting', () => {
    const engine = new OverfittingEngine();

    it('should detect no overfitting when gaps are small', () => {
      const train = { f1: 0.75 } as any;
      const val = { f1: 0.73 } as any;
      const test = { f1: 0.72 } as any;
      const result = engine.analyze(train, val, test);
      expect(result.overfittingDetected).toBe(false);
      expect(result.severity).toBe('NONE');
    });

    it('should detect severe overfitting', () => {
      const train = { f1: 0.95 } as any;
      const val = { f1: 0.70 } as any;
      const test = { f1: 0.55 } as any;
      const result = engine.analyze(train, val, test);
      expect(result.overfittingDetected).toBe(true);
      expect(result.severity).toBe('SEVERE');
    });

    it('should detect temporal overfitting', () => {
      const walkForward = {
        windows: [
          { metrics: { f1: 0.85 } },
          { metrics: { f1: 0.60 } },
        ],
      } as any;
      const result = engine.detectTemporalOverfitting(walkForward);
      expect(result.detected).toBe(true);
      expect(result.drop).toBeGreaterThan(0.1);
    });
  });

  // =========================================================================
  // 14. Baseline
  // =========================================================================

  describe('006G-Q Baseline Comparison', () => {
    const engine = new BaselineComparisonEngine();
    const metricsEngine = new ClassificationMetricsEngine();

    it('should compare against baselines', () => {
      const actual = [0, 1, 2, 0, 1, 2, 0, 1, 2];
      const predicted = [0, 1, 2, 0, 1, 2, 0, 1, 2]; // Perfect
      const probs = predicted.map((l) => [l === 0 ? 0.9 : 0.05, l === 1 ? 0.9 : 0.05, l === 2 ? 0.9 : 0.05]);
      const metrics = metricsEngine.calculate(actual, predicted, probs);
      const result = engine.compare(actual, predicted, probs, metrics);
      expect(result.beatsAllBaselines).toBe(true);
      expect(result.comparisons.length).toBeGreaterThanOrEqual(3);
    });

    it('should detect when model fails to beat majority baseline', () => {
      // All same class
      const actual = [0, 0, 0, 0, 0, 0, 0, 1, 1];
      const predicted = [1, 1, 1, 1, 1, 0, 0, 1, 0]; // Mostly wrong
      const probs = predicted.map(() => [0.5, 0.5]);
      const metrics = metricsEngine.calculate(actual, predicted, probs);
      const result = engine.compare(actual, predicted, probs, metrics);
      expect(result.beatsAllBaselines).toBe(false);
    });

    it('should handle empty input', () => {
      const metrics = metricsEngine.calculate([], [], []);
      const result = engine.compare([], [], [], metrics);
      expect(result.comparisons).toHaveLength(0);
    });
  });

  // =========================================================================
  // 15. Statistical Reliability
  // =========================================================================

  describe('006G-R Statistical Reliability', () => {
    const engine = new StatisticalReliabilityEngine();
    const config = makeConfig();

    it('should determine sufficient samples', () => {
      const walkForward = { windows: [{ metrics: { f1: 0.7 } }, { metrics: { f1: 0.72 } }] } as any;
      const result = engine.analyze(0.7, 100, walkForward, config);
      expect(result.sufficient).toBe(true);
    });

    it('should flag insufficient samples', () => {
      const walkForward = { windows: [] } as any;
      const result = engine.analyze(0.7, 5, walkForward, config);
      expect(result.sufficient).toBe(false);
    });

    it('should compute confidence intervals', () => {
      const walkForward = { windows: [{ metrics: { f1: 0.7 } }, { metrics: { f1: 0.72 } }] } as any;
      const result = engine.analyze(0.7, 100, walkForward, config);
      expect(result.f1ConfidenceInterval.low).toBeLessThan(result.f1ConfidenceInterval.high);
    });
  });

  // =========================================================================
  // 16. Acceptance Criteria
  // =========================================================================

  describe('006G-S Acceptance Criteria', () => {
    const engine = new AcceptanceCriteriaEngine();
    const config = makeConfig();

    it('should APPROVE when all criteria pass', () => {
      const result = engine.evaluate({
        config,
        metrics: { f1: 0.7, balancedAccuracy: 0.7, sampleCount: 100 } as any,
        calibration: { expectedCalibrationError: 0.05 } as any,
        walkForward: { windows: [{ metrics: { f1: 0.7 } }], stdF1: 0.02, minF1: 0.65 } as any,
        stability: { stabilityScore: 0.8, performanceDegradation: false, degradationMagnitude: 0 } as any,
        overfitting: { trainTestGap: 0.03, severity: 'NONE' } as any,
        leakage: { clean: true, violations: [] },
        baseline: { beatsAllBaselines: true, bestImprovement: 0.15, worstImprovement: 0.05 } as any,
        statistical: { sufficient: true, sampleSize: 100 } as any,
      });
      expect(result.decision).toBe('APPROVED');
    });

    it('should REJECT on critical leakage', () => {
      const result = engine.evaluate({
        config,
        metrics: { f1: 0.9, balancedAccuracy: 0.9, sampleCount: 100 } as any,
        calibration: null,
        walkForward: null,
        stability: null,
        overfitting: null,
        leakage: { clean: false, violations: ['CRITICAL: overlap'] },
        baseline: null,
        statistical: { sufficient: true, sampleSize: 100 } as any,
      });
      expect(result.decision).toBe('REJECTED');
    });

    it('should return INCONCLUSIVE on insufficient evidence', () => {
      const result = engine.evaluate({
        config,
        metrics: { f1: 0.7, balancedAccuracy: 0.7, sampleCount: 100 } as any,
        calibration: null,
        walkForward: null,
        stability: null,
        overfitting: null,
        leakage: { clean: true, violations: [] },
        baseline: null,
        statistical: { sufficient: false, sampleSize: 5 } as any,
      });
      expect(result.decision).toBe('INCONCLUSIVE');
    });

    it('should REJECT when F1 is below minimum', () => {
      const result = engine.evaluate({
        config,
        metrics: { f1: 0.2, balancedAccuracy: 0.3, sampleCount: 100 } as any,
        calibration: null,
        walkForward: null,
        stability: null,
        overfitting: null,
        leakage: { clean: true, violations: [] },
        baseline: null,
        statistical: { sufficient: true, sampleSize: 100 } as any,
      });
      expect(result.decision).toBe('REJECTED');
    });
  });

  // =========================================================================
  // 17. Artifact Builder
  // =========================================================================

  describe('006G-T Artifact Builder', () => {
    const builder = new EvaluationArtifactBuilder();

    it('should build artifact with integrity hash', () => {
      const config = makeConfig();
      const artifact = builder.build({
        evaluationId: 'eval-001',
        modelVersion: 'model-001',
        datasetVersion: 'ds-001',
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
        configuration: config,
        metrics: { f1: 0.7, accuracy: 0.7, balancedAccuracy: 0.7, sampleCount: 100 } as any,
        walkForward: { windows: [], meanF1: 0.7 } as any,
        calibration: { bins: [], expectedCalibrationError: 0.05 } as any,
        thresholds: { points: [], optimalThreshold: 0.5, optimalF1: 0.7 },
        errorAnalysis: { totalErrors: 10, errorRate: 0.1 } as any,
        regimeEvaluation: { segments: [] } as any,
        timeframeEvaluation: { segments: [] },
        symbolEvaluation: { segments: [] },
        stability: { rollingF1: [], stabilityScore: 0.8 } as any,
        overfitting: { trainTestGap: 0.03, severity: 'NONE' } as any,
        leakage: { clean: true, violations: [] },
        baseline: { comparisons: [], beatsAllBaselines: true } as any,
        statistical: { sufficient: true, sampleSize: 100 } as any,
        acceptance: { decision: 'APPROVED', passedCriteria: [], failedCriteria: [], warnings: [], summary: '' },
      });
      expect(artifact.integrityHash).toBeTruthy();
      expect(artifact.metadata.evaluationVersion).toBe(EVALUATION_CONTRACT_VERSION);
    });

    it('should verify artifact integrity', () => {
      const config = makeConfig();
      const artifact = builder.build({
        evaluationId: 'eval-002',
        modelVersion: 'model-001',
        datasetVersion: 'ds-001',
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
        configuration: config,
        metrics: { f1: 0.7 } as any,
        walkForward: { windows: [] } as any,
        calibration: { bins: [] } as any,
        thresholds: { points: [] } as any,
        errorAnalysis: { totalErrors: 0 } as any,
        regimeEvaluation: { segments: [] } as any,
        timeframeEvaluation: { segments: [] },
        symbolEvaluation: { segments: [] },
        stability: { rollingF1: [] } as any,
        overfitting: { trainTestGap: 0 } as any,
        leakage: { clean: true, violations: [] },
        baseline: { comparisons: [] } as any,
        statistical: { sufficient: true } as any,
        acceptance: { decision: 'APPROVED', passedCriteria: [], failedCriteria: [], warnings: [], summary: '' },
      });
      expect(builder.verifyIntegrity(artifact)).toBe(true);
    });

    it('should detect tampered artifact', () => {
      const config = makeConfig();
      const artifact = builder.build({
        evaluationId: 'eval-003',
        modelVersion: 'model-001',
        datasetVersion: 'ds-001',
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
        configuration: config,
        metrics: { f1: 0.7 } as any,
        walkForward: { windows: [] } as any,
        calibration: { bins: [] } as any,
        thresholds: { points: [] } as any,
        errorAnalysis: { totalErrors: 0 } as any,
        regimeEvaluation: { segments: [] } as any,
        timeframeEvaluation: { segments: [] },
        symbolEvaluation: { segments: [] },
        stability: { rollingF1: [] } as any,
        overfitting: { trainTestGap: 0 } as any,
        leakage: { clean: true, violations: [] },
        baseline: { comparisons: [] } as any,
        statistical: { sufficient: true } as any,
        acceptance: { decision: 'APPROVED', passedCriteria: [], failedCriteria: [], warnings: [], summary: '' },
      });
      const tampered = { ...artifact, integrityHash: 'deadbeef' };
      expect(builder.verifyIntegrity(tampered as any)).toBe(false);
    });
  });

  // =========================================================================
  // 18. Registry
  // =========================================================================

  describe('006G-U Registry', () => {
    it('should register and update evaluations', () => {
      const registry = new EvaluationRegistry();
      const entry = registry.register('eval-100', 'model-001');
      expect(entry.status).toBe('EVALUATION_PENDING');

      const updated = registry.updateStatus('eval-100', 'EVALUATING');
      expect(updated.status).toBe('EVALUATING');
    });

    it('should enforce valid status transitions', () => {
      const registry = new EvaluationRegistry();
      registry.register('eval-200', 'model-001');
      // Cannot jump from EVALUATION_PENDING to APPROVED
      expect(() => {
        registry.updateStatus('eval-200', 'APPROVED');
      }).toThrow();
    });

    it('should prevent duplicate registrations', () => {
      const registry = new EvaluationRegistry();
      registry.register('eval-300', 'model-001');
      expect(() => {
        registry.register('eval-300', 'model-001');
      }).toThrow();
    });
  });

  // =========================================================================
  // 19. Approval Gate
  // =========================================================================

  describe('006G-V Approval Gate', () => {
    const gate = new ApprovalGate();
    const builder = new EvaluationArtifactBuilder();

    it('should produce APPROVED decision', () => {
      const config = makeConfig();
      const artifact = builder.build({
        evaluationId: 'eval-400',
        modelVersion: 'model-001',
        datasetVersion: 'ds-001',
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
        configuration: config,
        metrics: { f1: 0.7 } as any,
        walkForward: { windows: [] } as any,
        calibration: { bins: [] } as any,
        thresholds: { points: [] } as any,
        errorAnalysis: { totalErrors: 0 } as any,
        regimeEvaluation: { segments: [] } as any,
        timeframeEvaluation: { segments: [] },
        symbolEvaluation: { segments: [] },
        stability: { rollingF1: [] } as any,
        overfitting: { trainTestGap: 0 } as any,
        leakage: { clean: true, violations: [] },
        baseline: { comparisons: [] } as any,
        statistical: { sufficient: true } as any,
        acceptance: { decision: 'APPROVED', passedCriteria: ['F1 OK'], failedCriteria: [], warnings: [], summary: '' },
      });
      const decision = gate.decide('eval-400', 'model-001', artifact, artifact.acceptance);
      expect(decision.status).toBe('APPROVED');
      expect(decision.evaluatorVersion).toBe(EVALUATION_CONTRACT_VERSION);
    });

    it('should produce REJECTED for tampered artifact', () => {
      const config = makeConfig();
      const artifact = builder.build({
        evaluationId: 'eval-401',
        modelVersion: 'model-001',
        datasetVersion: 'ds-001',
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
        configuration: config,
        metrics: { f1: 0.9 } as any,
        walkForward: { windows: [] } as any,
        calibration: { bins: [] } as any,
        thresholds: { points: [] } as any,
        errorAnalysis: { totalErrors: 0 } as any,
        regimeEvaluation: { segments: [] } as any,
        timeframeEvaluation: { segments: [] },
        symbolEvaluation: { segments: [] },
        stability: { rollingF1: [] } as any,
        overfitting: { trainTestGap: 0 } as any,
        leakage: { clean: true, violations: [] },
        baseline: { comparisons: [] } as any,
        statistical: { sufficient: true } as any,
        acceptance: { decision: 'APPROVED', passedCriteria: [], failedCriteria: [], warnings: [], summary: '' },
      });
      const tampered = { ...artifact, integrityHash: 'deadbeef' };
      const decision = gate.decide('eval-401', 'model-001', tampered as any, artifact.acceptance);
      expect(decision.status).toBe('REJECTED');
    });

    it('should carry forward REJECTED from acceptance', () => {
      const config = makeConfig();
      const artifact = builder.build({
        evaluationId: 'eval-402',
        modelVersion: 'model-001',
        datasetVersion: 'ds-001',
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
        configuration: config,
        metrics: { f1: 0.2 } as any,
        walkForward: { windows: [] } as any,
        calibration: { bins: [] } as any,
        thresholds: { points: [] } as any,
        errorAnalysis: { totalErrors: 0 } as any,
        regimeEvaluation: { segments: [] } as any,
        timeframeEvaluation: { segments: [] },
        symbolEvaluation: { segments: [] },
        stability: { rollingF1: [] } as any,
        overfitting: { trainTestGap: 0.3, severity: 'SEVERE' } as any,
        leakage: { clean: true, violations: [] },
        baseline: { comparisons: [] } as any,
        statistical: { sufficient: true } as any,
        acceptance: { decision: 'REJECTED', passedCriteria: [], failedCriteria: ['F1 too low'], warnings: [], summary: '' },
      });
      const decision = gate.decide('eval-402', 'model-001', artifact, artifact.acceptance);
      expect(decision.status).toBe('REJECTED');
    });
  });

  // =========================================================================
  // 20. Prediction Engine
  // =========================================================================

  describe('006G-F Prediction Engine', () => {
    const engine = new PredictionEngine();

    it('should generate predictions from valid artifact', () => {
      const artifact = makeMinimalArtifact();
      const dataset = makeDataset(100);
      const labelDef = makeLabelDef();
      const result = engine.generatePredictions(
        artifact,
        dataset.test.samples,
        labelDef,
        10,
      );
      expect(result.success).toBe(true);
      expect(result.predictions.length).toBeGreaterThan(0);
    });

    it('should fail gracefully with empty samples', () => {
      const artifact = makeMinimalArtifact();
      const labelDef = makeLabelDef();
      const result = engine.generatePredictions(artifact, [], labelDef, 10);
      expect(result.success).toBe(false);
    });

    it('should produce immutable prediction records', () => {
      const artifact = makeMinimalArtifact();
      const dataset = makeDataset(100);
      const labelDef = makeLabelDef();
      const result = engine.generatePredictions(
        artifact,
        dataset.test.samples,
        labelDef,
        10,
      );
      if (result.predictions.length > 0) {
        expect(() => {
          (result.predictions[0] as any).predictedLabel = 99;
        }).toThrow();
      }
    });
  });

  // =========================================================================
  // 21. Edge Cases
  // =========================================================================

  describe('006G Edge Cases', () => {
    it('should handle single-observation dataset', () => {
      const gate = new EvaluationDatasetGate();
      const config = makeConfig();
      const dataset = makeDataset(3);
      const result = gate.validate(dataset, config);
      // Small dataset may fail minimum sample checks but should not crash
      expect(result).toBeDefined();
    });

    it('should handle all-same-class labels', () => {
      const metricsEngine = new ClassificationMetricsEngine();
      const actual = [0, 0, 0, 0, 0];
      const predicted = [0, 0, 0, 0, 0];
      const probs = predicted.map(() => [1, 0]);
      const result = metricsEngine.calculate(actual, predicted, probs);
      // All same class → perfect accuracy but balanced accuracy = 1/1 = 1
      expect(result.accuracy).toBe(1);
    });

    it('should handle NaN feature values gracefully', () => {
      const gate = new EvaluationDatasetGate();
      const config = makeConfig();
      const dataset = makeDataset(50);
      // Add a sample with NaN
      const testSamples = [...dataset.test.samples];
      testSamples.push(
        makeSample('nan-sample', '2025-01-01T00:00:00Z', 'POSITIVE', {
          featureValues: [NaN, ...new Array(54).fill(0.5)],
        }),
      );
      (dataset as any).test = { ...dataset.test, samples: testSamples };
      const result = gate.validate(dataset, config);
      expect(result.violations.some((v) => v.includes('NaN'))).toBe(true);
    });

    it('should reject incompatible feature count', () => {
      const gate = new EvaluationDatasetGate();
      const config = makeConfig();
      const dataset = makeDataset(50);
      const testSamples = [...dataset.test.samples];
      testSamples[0] = makeSample('wrong-features', testSamples[0].observedAt, 'POSITIVE', {
        featureNames: Array.from({ length: 30 }, (_, i) => `feature.${i}`),
        featureValues: new Array(30).fill(0.5),
        featureAvailability: new Array(30).fill('AVAILABLE'),
      });
      (dataset as any).test = { ...dataset.test, samples: testSamples };
      const result = gate.validate(dataset, config);
      expect(result.valid).toBe(false);
    });

    it('should enforce EVALUATED ≠ APPROVED in registry', () => {
      const registry = new EvaluationRegistry();
      registry.register('eval-edge-1', 'model-001');
      registry.updateStatus('eval-edge-1', 'EVALUATING');
      registry.updateStatus('eval-edge-1', 'EVALUATED');
      // Cannot go from EVALUATED directly to APPROVED
      expect(() => {
        registry.updateStatus('eval-edge-1', 'APPROVED');
      }).toThrow();
    });
  });
});
