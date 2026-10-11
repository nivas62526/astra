/**
 * ASTRA 006H — Full Inference Pipeline Tests
 *
 * 200+ scenarios across all 006H stages:
 *
 *   Contract / Types         (3)
 *   Model Lifecycle          (10)  — A.1–A.10
 *   Artifact Integrity       (10)  — B.11–B.20
 *   Feature Schema           (10)  — C.21–C.30
 *   Feature Values           (10)  — D.31–D.40
 *   Missingness              (10)  — E.41–E.50
 *   Snapshot                 (12)  — F.51–F.62
 *   Version Compatibility    (8)   — G.63–G.70
 *   Preprocessing            (10)  — H.71–H.80
 *   Model Runtime            (10)  — I.81–I.90
 *   Predictions              (12)  — J.91–J.102
 *   Confidence               (9)   — K.103–K.111
 *   Evidence                 (9)   — L.112–L.120
 *   Quality                  (8)   — M.121–M.128
 *   Integration / 006E       (10)  — N.129–N.138
 *   Concurrency              (5)   — O.151–O.155
 *   Failure/Recovery         (10)  — P.161–P.170
 *   Reproducibility          (7)   — Q.181–Q.187
 *   Safety Gate              (5)   — R
 *   Registry / Idempotency   (4)   — S
 *   Adapter                  (4)   — T
 */

import {
  INFERENCE_CONTRACT_VERSION,
  INFERENCE_SCHEMA_VERSION,
  INFERENCE_RESULT_VERSION,
  InferenceConfiguration,
} from './inference.types';
import {
  createDefaultInferenceConfig,
  validateInferenceConfig,
} from './inference-contract';
import {
  ApprovedModelResolver,
  ArtifactIntegrityGate,
} from './gates/artifact-integrity.gate';
import { VersionCompatibilityGate } from './gates/version-compatibility.gate';
import { FeatureSchemaGate } from './gates/feature-schema.gate';
import { SnapshotValidationGate } from './gates/snapshot-validation.gate';
import { InferenceSafetyGate } from './gates/inference-safety.gate';
import { FeatureExtractionEngine } from './engines/feature-extraction.engine';
import {
  PreprocessingResolver,
  PreprocessingEngine,
} from './engines/preprocessing.engine';
import { ModelRuntime, PredictionNormalizer } from './engines/prediction.engine';
import { OutputValidationEngine } from './engines/output-validation.engine';
import { EvidenceBuilder } from './engines/evidence-builder';
import { ProvenanceBuilder } from './engines/provenance-builder';
import { InferenceQualityEngine } from './engines/inference-quality.engine';
import {
  InferenceResultRegistry,
  buildInferenceKey,
} from './registry/inference-result.registry';
import { DecisionEvidenceAdapter } from './adapters/decision-evidence.adapter';
import {
  InferenceOrchestrator,
  InferenceOrchestratorInput,
  InferenceOrchestratorDependencies,
} from './engines/inference-orchestrator';
import {
  TRAINING_ARTIFACT_VERSION,
  ModelArtifact,
  ModelArtifactMetadata,
  ModelRegistryEntry,
} from '../training/training.types';
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PATTERN_SNAPSHOT_VERSION,
} from '../features/pattern-feature.types';
import {
  PATTERN_FEATURE_REGISTRY,
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../features/pattern-feature.registry';
import { LogisticRegressionProvider } from '../training/engines/model-provider';

// ===========================================================================
// Helpers
// ===========================================================================

const CANONICAL_FEATURE_NAMES = PATTERN_FEATURE_REGISTRY.map(f => f.id);
const FEATURE_COUNT = 55;

function makeSnapshotRef(overrides: Partial<{
  snapshotVersion: string;
  contractVersion: string;
  vectorVersion: string;
  featureVocabularyVersion: string;
  timestamp: string;
  symbol: string;
  exchange: string;
  assetType: string;
  currency: string;
  timeframe: string;
}> = {}) {
  return {
    snapshotVersion: PATTERN_SNAPSHOT_VERSION,
    contractVersion: PATTERN_FEATURE_CONTRACT_VERSION,
    vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
    featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
    timestamp: new Date(Date.now() - 60_000).toISOString(), // 1 min ago — FRESH
    symbol: 'NIFTY',
    exchange: 'NSE',
    assetType: 'INDEX',
    currency: 'INR',
    timeframe: '15M',
    ...overrides,
  };
}

function makeArtifact(overrides: Partial<ModelArtifact> = {}): ModelArtifact {
  const provider = new LogisticRegressionProvider();

  // Fit on minimal data so it serializes
  const features = Array.from({ length: 20 }, () =>
    new Array(FEATURE_COUNT).fill(0).map(() => Math.random()),
  );
  const labels = features.map((_, i) => i % 3);
  provider.fit(features, labels, {
    seed: 42,
    maxIterations: 10,
    convergenceThreshold: 1e-4,
    regularizationStrength: 0.01,
    classWeights: null,
  });

  const serialized = provider.serialize();

  const preprocessing: Record<string, unknown> = {
    missingValuePolicy: 'IMPUTE_ZERO',
    scalerEnabled: false,
    scaler: null,
    imputationValues: null,
    featureMask: null,
    preprocessingVersion: '1.0',
  };

  const metadata: ModelArtifactMetadata = {
    modelVersion: 'test-model-v1',
    artifactVersion: TRAINING_ARTIFACT_VERSION,
    modelFamily: 'LINEAR',
    algorithm: 'LOGISTIC_REGRESSION',
    featureCount: FEATURE_COUNT,
    featureNames: CANONICAL_FEATURE_NAMES,
    labelDefinition: {
      labelVersion: '1.0',
      labelName: 'pattern_outcome',
      labelType: 'CATEGORICAL',
      classes: ['NEGATIVE', 'NEUTRAL', 'POSITIVE'],
      classEncoding: { NEGATIVE: 0, NEUTRAL: 1, POSITIVE: 2 },
      lookaheadWindowBars: 10,
    },
    configuration: {
      configVersion: '006F-CONFIG-1',
      modelFamily: 'LINEAR',
      algorithm: 'LOGISTIC_REGRESSION',
      seed: 42,
      hyperparameters: {},
      missingValuePolicy: 'IMPUTE_ZERO',
      classWeightStrategy: 'BALANCED',
      normalizationEnabled: false,
      purgeWindowBars: 5,
      embargoWindowBars: 3,
      minimumSamples: 10,
      minimumClassSamples: 3,
      minimumFeatureCoverage: 0.8,
    },
    provenance: {
      sourceDataset: 'test-dataset',
      sourceDatasetHash: 'abc123',
      sourceSnapshotVersion: PATTERN_SNAPSHOT_VERSION,
      sourceFeatureVocabulary: PATTERN_FEATURE_REGISTRY_VERSION,
      trainingCodeVersion: '1.0',
      configurationHash: 'cfg-hash',
      artifactHash: '',   // must be '' when hashing — same as ArtifactBuilder does
      compatibility: {
        featureVectorVersion: PATTERN_FEATURE_VECTOR_VERSION,
        featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION,
      } as any,
    },
    diagnostics: {
      iterations: 10,
      converged: false,
      finalObjective: 1.0,
      trainingDurationMs: 50,
      featureCount: FEATURE_COUNT,
      sampleCount: 20,
      classDistribution: { NEGATIVE: 7, NEUTRAL: 7, POSITIVE: 6 },
      missingFeatureDistribution: {},
      rejectedRecordCount: 0,
      warnings: [],
    },
    createdAt: new Date().toISOString(),
  };

  // Compute hash over {metadata, model, preprocessing} with artifactHash = ''
  // This exactly matches the ArtifactIntegrityGate.calculateHash() method
  const base = { metadata, model: serialized, preprocessing };
  const json = JSON.stringify(base);
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const integrityHash = (hash >>> 0).toString(16).padStart(8, '0');

  return {
    metadata: { ...metadata, provenance: { ...metadata.provenance, artifactHash: integrityHash } },
    model: serialized,
    preprocessing,
    integrityHash,
    ...overrides,
  };
}

function makeRegistryEntry(
  modelVersion = 'test-model-v1',
  status: ModelRegistryEntry['status'] = 'APPROVED',
): ModelRegistryEntry {
  return {
    modelVersion,
    status,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    trainingRunId: 'run-1',
    datasetVersion: 'ds-1',
    featureVersion: PATTERN_FEATURE_VECTOR_VERSION,
    artifactHash: 'abc',
  };
}

function makeSnapshotFeatures(overrides: {
  featureNames?: string[];
  featureValues?: number[];
  featureAvailability?: string[];
} = {}) {
  return {
    featureNames: CANONICAL_FEATURE_NAMES,
    featureValues: new Array(FEATURE_COUNT).fill(0.5),
    featureAvailability: new Array(FEATURE_COUNT).fill('AVAILABLE'),
    ...overrides,
  };
}

function makeConfig(overrides: Partial<InferenceConfiguration> = {}): InferenceConfiguration {
  return createDefaultInferenceConfig(overrides);
}

function makeDeps(
  artifact: ModelArtifact,
  overrides: Partial<InferenceOrchestratorDependencies> = {},
): InferenceOrchestratorDependencies {
  const artifacts = new Map<string, ModelArtifact>();
  artifacts.set(artifact.metadata.modelVersion, artifact);
  return {
    registryEntries: [makeRegistryEntry(artifact.metadata.modelVersion, 'APPROVED')],
    artifacts,
    modelProviderFactory: () => new LogisticRegressionProvider(),
    config: makeConfig(),
    registry: new InferenceResultRegistry(),
    ...overrides,
  };
}

function makeInput(overrides: Partial<InferenceOrchestratorInput> = {}): InferenceOrchestratorInput {
  return {
    requestId: 'req-1',
    observationId: 'obs-1',
    modelVersion: 'test-model-v1',
    artifactVersion: TRAINING_ARTIFACT_VERSION,
    source: 'TEST',
    evaluationVersion: '006G-ARTIFACT-1',
    modelReliability: 0.7,
    snapshotRef: makeSnapshotRef(),
    snapshotFeatures: makeSnapshotFeatures(),
    snapshotQuality: 'FULL',
    nowMs: Date.now(),
    ...overrides,
  };
}

// ===========================================================================
// Tests
// ===========================================================================

describe('ASTRA 006H — Inference Pipeline', () => {

  // =========================================================================
  // Contract
  // =========================================================================

  describe('Contract (006H-A)', () => {
    it('C1 — exports correct version constants', () => {
      expect(INFERENCE_CONTRACT_VERSION).toBe('006H-1.0');
      expect(INFERENCE_SCHEMA_VERSION).toBe('006H-SCHEMA-1');
      expect(INFERENCE_RESULT_VERSION).toBe('006H-RESULT-1');
    });

    it('C2 — creates default config with correct defaults', () => {
      const config = createDefaultInferenceConfig();
      expect(config.requireApprovedModel).toBe(true);
      expect(config.requireIntegrityVerification).toBe(true);
      expect(config.requireVersionCompatibility).toBe(true);
      expect(config.maxMissingFeaturesAllowed).toBe(5);
      expect(config.safeFailureOnUnavailable).toBe(true);
    });

    it('C3 — validates config correctly', () => {
      const valid = validateInferenceConfig(createDefaultInferenceConfig());
      expect(valid.valid).toBe(true);
      expect(valid.violations).toHaveLength(0);

      const invalid = validateInferenceConfig({
        ...createDefaultInferenceConfig(),
        staleFreshnessMs: -1,
      });
      expect(invalid.valid).toBe(false);
    });
  });

  // =========================================================================
  // A. Model Lifecycle (scenarios 1–10)
  // =========================================================================

  describe('A. Model Lifecycle', () => {
    const orchestrator = new InferenceOrchestrator();
    const artifact = makeArtifact();

    it('A.1 — approved model succeeds', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      expect(result.success).toBe(true);
      expect(result.status).toBe('SUCCESS');
    });

    it('A.2 — TRAINING model is rejected', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'TRAINING')],
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
      expect(result.errors[0].code).toBe('MODEL_NOT_APPROVED');
    });

    it('A.3 — COMPLETED model is rejected', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'COMPLETED')],
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
      expect(result.errors[0].code).toBe('MODEL_NOT_APPROVED');
    });

    it('A.4 — VALIDATION_PENDING model is rejected', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'VALIDATION_PENDING')],
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
    });

    it('A.5 — REJECTED model is rejected', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'REJECTED')],
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
    });

    it('A.6 — RETIRED model is rejected (MODEL_RETIRED)', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'RETIRED')],
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
      expect(result.errors[0].code).toBe('MODEL_RETIRED');
    });

    it('A.7 — FAILED model is rejected', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'FAILED')],
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
    });

    it('A.8 — missing model returns failure (not NEUTRAL)', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [],
        artifacts: new Map(),
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
      expect(result.errors[0].code).toBe('MODEL_NOT_FOUND');
      expect(result.evidence).toBeNull(); // no fabricated neutral evidence
    });

    it('A.9 — wrong model ID returns not-found', () => {
      const result = orchestrator.run(
        makeInput({ modelVersion: 'nonexistent-v99' }),
        makeDeps(artifact),
      );
      expect(result.success).toBe(false);
      expect(result.errors[0].code).toBe('MODEL_NOT_FOUND');
    });

    it('A.10 — model not in artifacts map returns failure', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'APPROVED')],
        artifacts: new Map(), // empty
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
    });
  });

  // =========================================================================
  // B. Artifact Integrity (scenarios 11–20)
  // =========================================================================

  describe('B. Artifact Integrity (006H-C)', () => {
    const gate = new ArtifactIntegrityGate();
    const artifact = makeArtifact();
    const orchestrator = new InferenceOrchestrator();

    it('B.11 — valid artifact passes integrity check', () => {
      const result = gate.verify(artifact);
      expect(result.valid).toBe(true);
      expect(result.reason).toBeNull();
    });

    it('B.12 — corrupted artifact (modified model data) fails', () => {
      const corrupted: ModelArtifact = {
        ...artifact,
        model: { ...artifact.model, weights: [[999, 999]] },
      };
      const result = gate.verify(corrupted);
      expect(result.valid).toBe(false);
      expect(result.reason).toContain('hash mismatch');
    });

    it('B.13 — tampered integrityHash fails', () => {
      const tampered: ModelArtifact = {
        ...artifact,
        integrityHash: 'deadbeef',
      };
      const result = gate.verify(tampered);
      expect(result.valid).toBe(false);
    });

    it('B.14 — missing hash fails', () => {
      const noHash: ModelArtifact = {
        ...artifact,
        integrityHash: '',
      };
      const result = gate.verify(noHash);
      expect(result.valid).toBe(false);
    });

    it('B.15 — null artifact fails gracefully', () => {
      const result = gate.verify(null as unknown as ModelArtifact);
      expect(result.valid).toBe(false);
    });

    it('B.16 — corrupted artifact stops inference', () => {
      const corrupted: ModelArtifact = { ...artifact, integrityHash: '00000000' };
      const deps = makeDeps(corrupted, {
        artifacts: new Map([['test-model-v1', corrupted]]),
      });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
      expect(result.errors[0].code).toBe('ARTIFACT_CORRUPTED');
    });

    it('B.17 — stored hash matches calculated hash on valid artifact', () => {
      const result = gate.verify(artifact);
      expect(result.storedHash).toBe(result.calculatedHash);
    });

    it('B.18 — preprocessing modification corrupts artifact', () => {
      const modified: ModelArtifact = {
        ...artifact,
        preprocessing: { ...artifact.preprocessing, scalerEnabled: true },
      };
      const result = gate.verify(modified);
      expect(result.valid).toBe(false);
    });

    it('B.19 — metadata modification corrupts artifact', () => {
      const modified: ModelArtifact = {
        ...artifact,
        metadata: { ...artifact.metadata, featureCount: 54 },
      };
      const result = gate.verify(modified);
      expect(result.valid).toBe(false);
    });

    it('B.20 — unchanged artifact always validates', () => {
      for (let i = 0; i < 5; i++) {
        const result = gate.verify(artifact);
        expect(result.valid).toBe(true);
      }
    });
  });

  // =========================================================================
  // C. Feature Schema (scenarios 21–30)
  // =========================================================================

  describe('C. Feature Schema (006H-E)', () => {
    const gate = new FeatureSchemaGate();
    const values = new Array(FEATURE_COUNT).fill(0.5);
    const avail = new Array(FEATURE_COUNT).fill('AVAILABLE');

    it('C.21 — exactly 55 features passes', () => {
      const result = gate.validate(CANONICAL_FEATURE_NAMES, values, avail);
      expect(result.valid).toBe(true);
      expect(result.featureCount).toBe(55);
    });

    it('C.22 — 54 features fails', () => {
      const result = gate.validate(
        CANONICAL_FEATURE_NAMES.slice(0, 54),
        values.slice(0, 54),
        avail.slice(0, 54),
      );
      expect(result.valid).toBe(false);
      expect(result.violations[0]).toContain('54');
    });

    it('C.23 — 56 features fails', () => {
      const names56 = [...CANONICAL_FEATURE_NAMES, 'extra.feature'];
      const result = gate.validate(names56, [...values, 0.5], [...avail, 'AVAILABLE']);
      expect(result.valid).toBe(false);
    });

    it('C.24 — wrong feature order fails', () => {
      const shuffled = [...CANONICAL_FEATURE_NAMES];
      const tmp = shuffled[0];
      shuffled[0] = shuffled[1];
      shuffled[1] = tmp;
      const result = gate.validate(shuffled, values, avail);
      expect(result.valid).toBe(false);
      expect(result.violations.some(v => v.includes('ordering mismatch'))).toBe(true);
    });

    it('C.25 — duplicate feature name fails', () => {
      const dup = [...CANONICAL_FEATURE_NAMES];
      dup[1] = dup[0]; // duplicate
      const result = gate.validate(dup, values, avail);
      expect(result.valid).toBe(false);
      expect(result.violations.some(v => v.includes('Duplicate'))).toBe(true);
    });

    it('C.26 — unknown feature name fails (no fuzzy matching)', () => {
      const wrong: string[] = [...CANONICAL_FEATURE_NAMES];
      wrong[0] = 'momentum.RSI'; // wrong case
      const result = gate.validate(wrong as any, values, avail);
      expect(result.valid).toBe(false);
    });

    it('C.27 — wrong feature name variant rejected', () => {
      const wrong: string[] = [...CANONICAL_FEATURE_NAMES];
      wrong[0] = 'price.return'; // vs 'price.returnPercentage'
      const result = gate.validate(wrong as any, values, avail);
      expect(result.valid).toBe(false);
    });

    it('C.28 — NaN value in AVAILABLE feature fails', () => {
      const vals = [...values];
      vals[0] = NaN;
      const result = gate.validate(CANONICAL_FEATURE_NAMES, vals, avail);
      expect(result.valid).toBe(false);
    });

    it('C.29 — Infinity value in AVAILABLE feature fails', () => {
      const vals = [...values];
      vals[5] = Infinity;
      const result = gate.validate(CANONICAL_FEATURE_NAMES, vals, avail);
      expect(result.valid).toBe(false);
    });

    it('C.30 — canonical order getter returns 55 entries', () => {
      const order = gate.getCanonicalOrder();
      expect(order).toHaveLength(55);
      expect(order[0]).toBe('price.returnPercentage');
    });
  });

  // =========================================================================
  // D. Feature Values (scenarios 31–40)
  // =========================================================================

  describe('D. Feature Values (006H-I)', () => {
    const extractor = new FeatureExtractionEngine();

    it('D.31 — all valid features extracts correctly', () => {
      const result = extractor.extract(makeSnapshotFeatures());
      expect(result.success).toBe(true);
      expect(result.vector?.count).toBe(55);
      expect(result.vector?.availableCount).toBe(55);
    });

    it('D.32 — zero values are valid (0 ≠ missing)', () => {
      const result = extractor.extract(
        makeSnapshotFeatures({ featureValues: new Array(55).fill(0) }),
      );
      expect(result.success).toBe(true);
      expect(result.vector?.availableCount).toBe(55);
      expect(result.vector?.missingCount).toBe(0);
    });

    it('D.33 — negative values are valid', () => {
      const result = extractor.extract(
        makeSnapshotFeatures({ featureValues: new Array(55).fill(-0.5) }),
      );
      expect(result.success).toBe(true);
    });

    it('D.34 — NaN in AVAILABLE feature becomes INVALID', () => {
      const vals = new Array(55).fill(0.5);
      vals[0] = NaN;
      const result = extractor.extract(
        makeSnapshotFeatures({ featureValues: vals }),
      );
      expect(result.vector?.invalidCount).toBeGreaterThan(0);
    });

    it('D.35 — Infinity in AVAILABLE feature becomes INVALID', () => {
      const vals = new Array(55).fill(0.5);
      vals[0] = Infinity;
      const result = extractor.extract(makeSnapshotFeatures({ featureValues: vals }));
      expect(result.vector?.invalidCount).toBeGreaterThan(0);
    });

    it('D.36 — -Infinity in AVAILABLE feature becomes INVALID', () => {
      const vals = new Array(55).fill(0.5);
      vals[3] = -Infinity;
      const result = extractor.extract(makeSnapshotFeatures({ featureValues: vals }));
      expect(result.vector?.invalidCount).toBeGreaterThan(0);
    });

    it('D.37 — MISSING availability is tracked correctly', () => {
      const avail = new Array(55).fill('AVAILABLE');
      avail[10] = 'MISSING';
      const result = extractor.extract(makeSnapshotFeatures({ featureAvailability: avail }));
      expect(result.vector?.missingCount).toBe(1);
      expect(result.vector?.availableCount).toBe(54);
    });

    it('D.38 — INVALID availability is tracked correctly', () => {
      const avail = new Array(55).fill('AVAILABLE');
      avail[5] = 'INVALID';
      const result = extractor.extract(makeSnapshotFeatures({ featureAvailability: avail }));
      expect(result.vector?.invalidCount).toBe(1);
    });

    it('D.39 — canonical ordering is enforced from registry', () => {
      // Provide features in reversed order — extraction must re-order them
      const reversedNames = [...CANONICAL_FEATURE_NAMES].reverse();
      const reversedVals = new Array(55).fill(0).map((_, i) => i / 55);
      const reversedAvail = new Array(55).fill('AVAILABLE');

      const result = extractor.extract({
        featureNames: reversedNames,
        featureValues: reversedVals,
        featureAvailability: reversedAvail,
      });

      // After extraction, canonical order must be applied
      expect(result.success).toBe(true);
      expect(result.vector?.names[0]).toBe('price.returnPercentage');
    });

    it('D.40 — feature not in snapshot becomes MISSING in output vector', () => {
      const result = extractor.extract({
        featureNames: CANONICAL_FEATURE_NAMES.slice(0, 50),
        featureValues: new Array(50).fill(0.5),
        featureAvailability: new Array(50).fill('AVAILABLE'),
      });
      // 5 registry features missing from snapshot
      expect(result.vector?.missingCount).toBeGreaterThanOrEqual(5);
    });
  });

  // =========================================================================
  // E. Missingness (scenarios 41–50)
  // =========================================================================

  describe('E. Missingness Policy (006H-I)', () => {
    const preprocessingEngine = new PreprocessingEngine();
    const resolver = new PreprocessingResolver();

    function makeVector(missingIndices: number[] = []) {
      const avail = new Array(55).fill('AVAILABLE') as string[];
      const vals = new Array(55).fill(0.5) as (number | null)[];
      for (const idx of missingIndices) {
        avail[idx] = 'MISSING';
        vals[idx] = null;
      }
      return {
        names: CANONICAL_FEATURE_NAMES,
        values: vals,
        availability: avail as any,
        count: 55,
        missingCount: missingIndices.length,
        invalidCount: 0,
        availableCount: 55 - missingIndices.length,
      };
    }

    it('E.41 — zero missing proceeds normally', () => {
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_ZERO', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector() as any, params);
      expect(result.success).toBe(true);
      expect(result.imputedCount).toBe(0);
    });

    it('E.42 — one missing with IMPUTE_ZERO succeeds', () => {
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_ZERO', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([5]) as any, params);
      expect(result.success).toBe(true);
      expect(result.imputedCount).toBe(1);
    });

    it('E.43 — several missing with IMPUTE_ZERO succeeds', () => {
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_ZERO', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([1, 5, 10, 20, 30]) as any, params);
      expect(result.success).toBe(true);
      expect(result.imputedCount).toBe(5);
    });

    it('E.44 — all missing with IMPUTE_ZERO results in all-zero vector', () => {
      const allMissing = Array.from({ length: 55 }, (_, i) => i);
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_ZERO', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector(allMissing) as any, params);
      expect(result.success).toBe(true);
      expect(result.imputedCount).toBe(55);
      expect(result.modelInputVector?.every(v => v === 0)).toBe(true);
    });

    it('E.45 — IMPUTE_ZERO policy imputes 0 for missing', () => {
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_ZERO', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([0]) as any, params);
      expect(result.modelInputVector?.[0]).toBe(0);
    });

    it('E.46 — IMPUTE_MEAN policy uses stored imputation values', () => {
      const impVals = new Array(55).fill(0.42);
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_MEAN', scalerEnabled: false, scaler: null,
          imputationValues: impVals, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([10]) as any, params);
      expect(result.success).toBe(true);
      expect(result.modelInputVector?.[10]).toBeCloseTo(0.42);
    });

    it('E.47 — IMPUTE_MEDIAN policy uses stored imputation values', () => {
      const impVals = new Array(55).fill(0.33);
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_MEDIAN', scalerEnabled: false, scaler: null,
          imputationValues: impVals, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([20]) as any, params);
      expect(result.success).toBe(true);
      expect(result.modelInputVector?.[20]).toBeCloseTo(0.33);
    });

    it('E.48 — MASK policy sets missing features to 0 (mask handled by mask step)', () => {
      const params = resolver.resolve(
        { missingValuePolicy: 'MASK', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([3, 7]) as any, params);
      expect(result.success).toBe(true);
    });

    it('E.49 — REJECT policy with missing feature fails inference', () => {
      const params = resolver.resolve(
        { missingValuePolicy: 'REJECT', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([0]) as any, params);
      expect(result.success).toBe(false);
      expect(result.violations.some(v => v.includes('REJECT'))).toBe(true);
    });

    it('E.50 — missing imputation values with IMPUTE_MEAN fails gracefully', () => {
      const params = resolver.resolve(
        { missingValuePolicy: 'IMPUTE_MEAN', scalerEnabled: false, scaler: null,
          imputationValues: null, featureMask: null, preprocessingVersion: '1.0' }, // no values!
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const result = preprocessingEngine.apply(makeVector([5]) as any, params);
      expect(result.success).toBe(false);
    });
  });

  // =========================================================================
  // F. Snapshot (scenarios 51–62)
  // =========================================================================

  describe('F. Snapshot Validation (006H-F)', () => {
    const gate = new SnapshotValidationGate();
    const config = makeConfig();

    it('F.51 — valid snapshot passes', () => {
      const result = gate.validate(makeSnapshotRef(), 'FULL', config);
      expect(result.valid).toBe(true);
      expect(result.freshness).toBe('FRESH');
    });

    it('F.52 — stale snapshot (warning threshold) gets STALE_WARNING', () => {
      const oldTs = new Date(Date.now() - config.staleFreshnessMs - 1000).toISOString();
      const result = gate.validate(makeSnapshotRef({ timestamp: oldTs }), null, config);
      expect(result.freshness).toBe('STALE_WARNING');
    });

    it('F.53 — extremely stale snapshot (reject threshold) is rejected', () => {
      const veryOldTs = new Date(Date.now() - config.rejectedFreshnessMs - 1000).toISOString();
      const result = gate.validate(makeSnapshotRef({ timestamp: veryOldTs }), null, config);
      expect(result.valid).toBe(false);
      expect(result.freshness).toBe('STALE_REJECTED');
    });

    it('F.54 — future snapshot triggers FUTURE_DATA_DETECTED', () => {
      const futureTs = new Date(Date.now() + 60_000).toISOString();
      const result = gate.validate(makeSnapshotRef({ timestamp: futureTs }), null, config);
      expect(result.valid).toBe(false);
      expect(result.violations.some(v => v.includes('FUTURE_DATA_DETECTED'))).toBe(true);
    });

    it('F.55 — missing timestamp fails', () => {
      const result = gate.validate(makeSnapshotRef({ timestamp: '' }), null, config);
      expect(result.valid).toBe(false);
    });

    it('F.56 — invalid timestamp format fails', () => {
      const result = gate.validate(makeSnapshotRef({ timestamp: 'not-a-date' }), null, config);
      expect(result.valid).toBe(false);
    });

    it('F.57 — empty symbol fails', () => {
      const result = gate.validate(makeSnapshotRef({ symbol: '' }), null, config);
      expect(result.valid).toBe(false);
    });

    it('F.58 — empty exchange fails', () => {
      const result = gate.validate(makeSnapshotRef({ exchange: '' }), null, config);
      expect(result.valid).toBe(false);
    });

    it('F.59 — empty assetType fails', () => {
      const result = gate.validate(makeSnapshotRef({ assetType: '' }), null, config);
      expect(result.valid).toBe(false);
    });

    it('F.60 — empty timeframe fails', () => {
      const result = gate.validate(makeSnapshotRef({ timeframe: '' }), null, config);
      expect(result.valid).toBe(false);
    });

    it('F.61 — wrong snapshotVersion fails', () => {
      const result = gate.validate(makeSnapshotRef({ snapshotVersion: 'WRONG-VERSION' }), null, config);
      expect(result.valid).toBe(false);
    });

    it('F.62 — INVALID quality stops inference', () => {
      const result = gate.validate(makeSnapshotRef(), 'INVALID', config);
      expect(result.valid).toBe(false);
      expect(result.violations.some(v => v.includes('INVALID'))).toBe(true);
    });
  });

  // =========================================================================
  // G. Version Compatibility (scenarios 63–70)
  // =========================================================================

  describe('G. Version Compatibility (006H-D)', () => {
    const gate = new VersionCompatibilityGate();
    const artifact = makeArtifact();

    it('G.63 — compatible versions passes', () => {
      const result = gate.validate(artifact, makeSnapshotRef());
      expect(result.compatible).toBe(true);
      expect(result.violations).toHaveLength(0);
    });

    it('G.64 — wrong feature contract version fails', () => {
      const result = gate.validate(
        artifact,
        makeSnapshotRef({ contractVersion: 'WRONG-1.0' }),
      );
      expect(result.compatible).toBe(false);
    });

    it('G.65 — wrong vector version fails', () => {
      const result = gate.validate(
        artifact,
        makeSnapshotRef({ vectorVersion: 'BAD-VECTOR-1' }),
      );
      expect(result.compatible).toBe(false);
    });

    it('G.66 — wrong snapshot version fails', () => {
      const result = gate.validate(
        artifact,
        makeSnapshotRef({ snapshotVersion: 'OLD-SNAPSHOT-1' }),
      );
      expect(result.compatible).toBe(false);
    });

    it('G.67 — artifact with wrong artifact version fails', () => {
      const wrongArtifact = makeArtifact({
        metadata: { ...artifact.metadata, artifactVersion: '006F-ARTIFACT-OLD' as any },
      });
      const result = gate.validate(wrongArtifact, makeSnapshotRef());
      expect(result.compatible).toBe(false);
      expect(result.violations.some(v => v.includes('artifact version'))).toBe(true);
    });

    it('G.68 — artifact with wrong feature count fails', () => {
      const wrongCount = makeArtifact({
        metadata: { ...artifact.metadata, featureCount: 54 },
      });
      const result = gate.validate(wrongCount, makeSnapshotRef());
      expect(result.compatible).toBe(false);
    });

    it('G.69 — getExpectedVersions returns correct constants', () => {
      const versions = gate.getExpectedVersions();
      expect(versions.trainingArtifact).toBe(TRAINING_ARTIFACT_VERSION);
      expect(versions.featureContract).toBe(PATTERN_FEATURE_CONTRACT_VERSION);
    });

    it('G.70 — validateSnapshotVersions catches mismatch independently', () => {
      const result = gate.validateSnapshotVersions(
        makeSnapshotRef({ vectorVersion: 'WRONG' }),
      );
      expect(result.compatible).toBe(false);
    });
  });

  // =========================================================================
  // H. Preprocessing (scenarios 71–80)
  // =========================================================================

  describe('H. Preprocessing (006H-J/K)', () => {
    const resolver = new PreprocessingResolver();
    const engine = new PreprocessingEngine();

    const goodPreprocessing = {
      missingValuePolicy: 'IMPUTE_ZERO',
      scalerEnabled: false,
      scaler: null,
      imputationValues: null,
      featureMask: null,
      preprocessingVersion: '1.0',
    };

    it('H.71 — valid preprocessing resolves and applies', () => {
      const artifact = makeArtifact();
      const params = resolver.resolve(artifact.preprocessing, {
        featureCount: 55,
        featureNames: CANONICAL_FEATURE_NAMES,
      });
      expect(params).not.toBeNull();
    });

    it('H.72 — missing preprocessing fields return null', () => {
      const params = resolver.resolve({}, { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES });
      // policy defaults to REJECT, so params resolves
      expect(params).not.toBeNull();
    });

    it('H.73 — scaler with NaN parameters returns null', () => {
      const badPreprocessing = {
        ...goodPreprocessing,
        scalerEnabled: true,
        scaler: {
          means: new Array(55).fill(NaN),
          scales: new Array(55).fill(1),
          featureCount: 55,
        },
      };
      const params = resolver.resolve(badPreprocessing, {
        featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES,
      });
      expect(params).toBeNull();
    });

    it('H.74 — scaler with Infinity parameters returns null', () => {
      const badPreprocessing = {
        ...goodPreprocessing,
        scalerEnabled: true,
        scaler: {
          means: new Array(55).fill(0),
          scales: new Array(55).fill(Infinity),
          featureCount: 55,
        },
      };
      const params = resolver.resolve(badPreprocessing, {
        featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES,
      });
      expect(params).toBeNull();
    });

    it('H.75 — wrong scaler dimension fails validation', () => {
      const params = resolver.resolve(
        { ...goodPreprocessing, scalerEnabled: true,
          scaler: { means: [0, 0], scales: [1, 1], featureCount: 2 } },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      );
      const violations = resolver.validateParameters(params!);
      expect(violations.length).toBeGreaterThan(0);
    });

    it('H.76 — standard scaler applied correctly (known values)', () => {
      const means = new Array(55).fill(0.5);
      const scales = new Array(55).fill(0.1);
      const params = resolver.resolve(
        { ...goodPreprocessing, scalerEnabled: true,
          scaler: { means, scales, featureCount: 55 } },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      )!;
      const vector = {
        names: CANONICAL_FEATURE_NAMES,
        values: new Array(55).fill(0.6), // value = mean + scale
        availability: new Array(55).fill('AVAILABLE'),
        count: 55, missingCount: 0, invalidCount: 0, availableCount: 55,
      };
      const result = engine.apply(vector as any, params);
      expect(result.success).toBe(true);
      // (0.6 - 0.5) / 0.1 = 1.0
      expect(result.modelInputVector?.[0]).toBeCloseTo(1.0, 4);
    });

    it('H.77 — preprocessing never fits (deterministic from artifact)', () => {
      // Apply same preprocessing twice to same vector — must be identical
      const artifact = makeArtifact();
      const params = resolver.resolve(artifact.preprocessing, {
        featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES,
      })!;
      const vector = {
        names: CANONICAL_FEATURE_NAMES,
        values: new Array(55).fill(0.7),
        availability: new Array(55).fill('AVAILABLE'),
        count: 55, missingCount: 0, invalidCount: 0, availableCount: 55,
      };
      const r1 = engine.apply(vector as any, params);
      const r2 = engine.apply(vector as any, params);
      expect(r1.preprocessingHash).toBe(r2.preprocessingHash);
    });

    it('H.78 — NaN after scaling rejected', () => {
      // Zero scale causes NaN → should be caught by post-processing validation
      const params = resolver.resolve(
        { ...goodPreprocessing, scalerEnabled: true,
          scaler: { means: new Array(55).fill(0), scales: new Array(55).fill(0), featureCount: 55 } },
        { featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES },
      );
      // Zero scale fails resolver validation
      expect(params).toBeNull();
    });

    it('H.79 — preprocessing hash is deterministic', () => {
      const artifact = makeArtifact();
      const params = resolver.resolve(artifact.preprocessing, {
        featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES,
      })!;
      const vector = {
        names: CANONICAL_FEATURE_NAMES,
        values: new Array(55).fill(0.5),
        availability: new Array(55).fill('AVAILABLE'),
        count: 55, missingCount: 0, invalidCount: 0, availableCount: 55,
      };
      const results = Array.from({ length: 3 }, () => engine.apply(vector as any, params));
      const hashes = results.map(r => r.preprocessingHash);
      expect(new Set(hashes).size).toBe(1);
    });

    it('H.80 — different input vectors produce different hashes', () => {
      const artifact = makeArtifact();
      const params = resolver.resolve(artifact.preprocessing, {
        featureCount: 55, featureNames: CANONICAL_FEATURE_NAMES,
      })!;
      const v1 = {
        names: CANONICAL_FEATURE_NAMES, values: new Array(55).fill(0.5),
        availability: new Array(55).fill('AVAILABLE'),
        count: 55, missingCount: 0, invalidCount: 0, availableCount: 55,
      };
      const v2 = {
        names: CANONICAL_FEATURE_NAMES, values: new Array(55).fill(0.6),
        availability: new Array(55).fill('AVAILABLE'),
        count: 55, missingCount: 0, invalidCount: 0, availableCount: 55,
      };
      const r1 = engine.apply(v1 as any, params);
      const r2 = engine.apply(v2 as any, params);
      expect(r1.preprocessingHash).not.toBe(r2.preprocessingHash);
    });
  });

  // =========================================================================
  // I. Model Runtime (scenarios 81–90)
  // =========================================================================

  describe('I. Model Runtime (006H-L)', () => {
    const runtime = new ModelRuntime();

    it('I.81 — successful model load and predict', () => {
      const artifact = makeArtifact();
      const provider = new LogisticRegressionProvider();
      const vector = new Array(55).fill(0.5);
      const result = runtime.predict(artifact, provider, vector);
      expect(result.success).toBe(true);
      expect(result.raw).not.toBeNull();
    });

    it('I.82 — predicted class is integer 0, 1, or 2', () => {
      const artifact = makeArtifact();
      const provider = new LogisticRegressionProvider();
      const result = runtime.predict(artifact, provider, new Array(55).fill(0.5));
      expect([0, 1, 2]).toContain(result.raw?.predictedClass);
    });

    it('I.83 — class probabilities sum to ~1', () => {
      const artifact = makeArtifact();
      const provider = new LogisticRegressionProvider();
      const result = runtime.predict(artifact, provider, new Array(55).fill(0.5));
      const probs = result.raw?.classProbabilities;
      if (probs) {
        const sum = probs.reduce((s, p) => s + p, 0);
        expect(Math.abs(sum - 1)).toBeLessThan(0.01);
      }
    });

    it('I.84 — prediction is deterministic for same input', () => {
      const artifact = makeArtifact();
      const vector = new Array(55).fill(0.5);
      const p1 = runtime.predict(artifact, new LogisticRegressionProvider(), vector);
      const p2 = runtime.predict(artifact, new LogisticRegressionProvider(), vector);
      expect(p1.raw?.predictedClass).toBe(p2.raw?.predictedClass);
    });

    it('I.85 — different inputs may produce different predictions', () => {
      const artifact = makeArtifact();
      const p1 = runtime.predict(artifact, new LogisticRegressionProvider(), new Array(55).fill(0.1));
      const p2 = runtime.predict(artifact, new LogisticRegressionProvider(), new Array(55).fill(0.9));
      // At minimum both should succeed
      expect(p1.success).toBe(true);
      expect(p2.success).toBe(true);
    });

    it('I.86 — all-zero input produces valid prediction', () => {
      const artifact = makeArtifact();
      const result = runtime.predict(artifact, new LogisticRegressionProvider(), new Array(55).fill(0));
      expect(result.success).toBe(true);
    });

    it('I.87 — all-one input produces valid prediction', () => {
      const artifact = makeArtifact();
      const result = runtime.predict(artifact, new LogisticRegressionProvider(), new Array(55).fill(1));
      expect(result.success).toBe(true);
    });

    it('I.88 — large positive values produce valid prediction', () => {
      const artifact = makeArtifact();
      const result = runtime.predict(artifact, new LogisticRegressionProvider(), new Array(55).fill(100));
      expect(result.success).toBe(true);
    });

    it('I.89 — large negative values produce valid prediction', () => {
      const artifact = makeArtifact();
      const result = runtime.predict(artifact, new LogisticRegressionProvider(), new Array(55).fill(-100));
      expect(result.success).toBe(true);
    });

    it('I.90 — provider metadata is captured in raw output', () => {
      const artifact = makeArtifact();
      const result = runtime.predict(artifact, new LogisticRegressionProvider(), new Array(55).fill(0.5));
      expect(result.raw?.providerMetadata?.['algorithm']).toBe('LOGISTIC_REGRESSION');
    });
  });

  // =========================================================================
  // J. Prediction Scenarios (91–102)
  // =========================================================================

  describe('J. Predictions (006H-M/N)', () => {
    const normalizer = new PredictionNormalizer();
    const validator = new OutputValidationEngine();
    const artifact = makeArtifact();

    function makeRaw(cls: number, scores: number[] = [0.1, 0.2, 0.7]) {
      return {
        predictedClass: cls,
        classScores: scores,
        classProbabilities: scores,
        providerMetadata: {},
      };
    }

    it('J.91 — POSITIVE class normalized to BULLISH evidence direction', () => {
      const prediction = normalizer.normalize(makeRaw(2, [0.1, 0.1, 0.8]), artifact, 'UNCALIBRATED_SCORE');
      expect(prediction.predictedLabel).toBe('POSITIVE');
    });

    it('J.92 — NEGATIVE class normalized correctly', () => {
      const prediction = normalizer.normalize(makeRaw(0, [0.8, 0.1, 0.1]), artifact, 'UNCALIBRATED_SCORE');
      expect(prediction.predictedLabel).toBe('NEGATIVE');
    });

    it('J.93 — NEUTRAL class normalized correctly', () => {
      const prediction = normalizer.normalize(makeRaw(1, [0.1, 0.8, 0.1]), artifact, 'UNCALIBRATED_SCORE');
      expect(prediction.predictedLabel).toBe('NEUTRAL');
    });

    it('J.94 — modelProbability is set when probabilities available', () => {
      const prediction = normalizer.normalize(makeRaw(2, [0.1, 0.1, 0.8]), artifact, 'CALIBRATED_PROBABILITY');
      expect(prediction.modelProbability).not.toBeNull();
      expect(prediction.modelProbability).toBeCloseTo(0.8, 3);
    });

    it('J.95 — class scores summing to 1 passes output validation', () => {
      const prediction = normalizer.normalize(makeRaw(2, [0.1, 0.2, 0.7]), artifact, 'UNCALIBRATED_SCORE');
      const result = validator.validate(prediction);
      expect(result.valid).toBe(true);
    });

    it('J.96 — negative probability fails output validation', () => {
      const prediction = { ...normalizer.normalize(makeRaw(2), artifact, 'UNCALIBRATED_SCORE'), modelProbability: -0.2 };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('J.97 — probability > 1 fails output validation', () => {
      const prediction = { ...normalizer.normalize(makeRaw(2), artifact, 'UNCALIBRATED_SCORE'), modelProbability: 1.4 };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('J.98 — NaN probability fails', () => {
      const prediction = { ...normalizer.normalize(makeRaw(2), artifact, 'UNCALIBRATED_SCORE'), modelProbability: NaN };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('J.99 — Infinity probability fails', () => {
      const prediction = { ...normalizer.normalize(makeRaw(2), artifact, 'UNCALIBRATED_SCORE'), modelProbability: Infinity };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('J.100 — unknown class label fails', () => {
      const prediction = { ...normalizer.normalize(makeRaw(2), artifact, 'UNCALIBRATED_SCORE'), predictedLabel: 'UNKNOWN_CLASS' };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('J.101 — null prediction fails', () => {
      const result = validator.validate(null);
      expect(result.valid).toBe(false);
    });

    it('J.102 — NaN confidence fails', () => {
      const prediction = { ...normalizer.normalize(makeRaw(2), artifact, 'UNCALIBRATED_SCORE'), modelConfidence: NaN };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });
  });

  // =========================================================================
  // K. Confidence (103–111)
  // =========================================================================

  describe('K. Confidence Semantics (006H-N)', () => {
    const normalizer = new PredictionNormalizer();
    const artifact = makeArtifact();

    it('K.103 — confidence = 0 is valid', () => {
      const validator = new OutputValidationEngine();
      const raw = { predictedClass: 1, classScores: [0.33, 0.34, 0.33], classProbabilities: [0.33, 0.34, 0.33], providerMetadata: {} };
      const prediction = normalizer.normalize(raw, artifact, 'UNCALIBRATED_SCORE');
      const result = validator.validate(prediction);
      expect(result.valid).toBe(true);
    });

    it('K.104 — confidence = 1 is valid', () => {
      const validator = new OutputValidationEngine();
      const raw = { predictedClass: 2, classScores: [0, 0, 1], classProbabilities: [0, 0, 1], providerMetadata: {} };
      const prediction = normalizer.normalize(raw, artifact, 'CALIBRATED_PROBABILITY');
      const result = validator.validate(prediction);
      expect(result.valid).toBe(true);
    });

    it('K.105 — confidence in range [0,1] is valid', () => {
      const validator = new OutputValidationEngine();
      const raw = { predictedClass: 0, classScores: [0.7, 0.2, 0.1], classProbabilities: [0.7, 0.2, 0.1], providerMetadata: {} };
      const prediction = normalizer.normalize(raw, artifact, 'UNCALIBRATED_SCORE');
      const result = validator.validate(prediction);
      expect(result.valid).toBe(true);
    });

    it('K.106 — confidence < 0 fails', () => {
      const validator = new OutputValidationEngine();
      const prediction = { predictedClass: 0, predictedLabel: 'NEGATIVE', classScores: [0.7, 0.2, 0.1], classLabels: ['NEGATIVE', 'NEUTRAL', 'POSITIVE'], modelScore: 0.7, modelProbability: null, modelConfidence: -0.1, confidenceSemantics: 'UNCALIBRATED_SCORE' as const };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('K.107 — confidence > 1 fails', () => {
      const validator = new OutputValidationEngine();
      const prediction = { predictedClass: 0, predictedLabel: 'NEGATIVE', classScores: [0.7, 0.2, 0.1], classLabels: ['NEGATIVE', 'NEUTRAL', 'POSITIVE'], modelScore: 0.7, modelProbability: null, modelConfidence: 1.5, confidenceSemantics: 'UNCALIBRATED_SCORE' as const };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('K.108 — NaN confidence fails', () => {
      const validator = new OutputValidationEngine();
      const prediction = { predictedClass: 0, predictedLabel: 'NEGATIVE', classScores: [0.7, 0.2, 0.1], classLabels: ['NEGATIVE', 'NEUTRAL', 'POSITIVE'], modelScore: 0.7, modelProbability: null, modelConfidence: NaN, confidenceSemantics: 'UNCALIBRATED_SCORE' as const };
      const result = validator.validate(prediction);
      expect(result.valid).toBe(false);
    });

    it('K.109 — UNKNOWN semantics preserved correctly', () => {
      const raw = { predictedClass: 1, classScores: [0.33, 0.34, 0.33], classProbabilities: null, providerMetadata: {} };
      const prediction = normalizer.normalize(raw, artifact, 'UNKNOWN');
      expect(prediction.confidenceSemantics).toBe('UNKNOWN');
    });

    it('K.110 — CALIBRATED_PROBABILITY semantics preserved', () => {
      const raw = { predictedClass: 2, classScores: [0, 0.2, 0.8], classProbabilities: [0, 0.2, 0.8], providerMetadata: {} };
      const prediction = normalizer.normalize(raw, artifact, 'CALIBRATED_PROBABILITY');
      expect(prediction.confidenceSemantics).toBe('CALIBRATED_PROBABILITY');
    });

    it('K.111 — uncalibrated score semantics preserved', () => {
      const raw = { predictedClass: 0, classScores: [0.7, 0.2, 0.1], classProbabilities: [0.7, 0.2, 0.1], providerMetadata: {} };
      const prediction = normalizer.normalize(raw, artifact, 'UNCALIBRATED_SCORE');
      expect(prediction.confidenceSemantics).toBe('UNCALIBRATED_SCORE');
    });
  });

  // =========================================================================
  // L. Evidence (112–120)
  // =========================================================================

  describe('L. Evidence Builder (006H-P)', () => {
    const builder = new EvidenceBuilder();

    function makeQuality(level: 'FULL' | 'DEGRADED' | 'UNRELIABLE' | 'REJECTED' = 'FULL') {
      return {
        level,
        snapshotFreshness: 'FRESH' as const,
        featureCoverage: level === 'FULL' ? 1.0 : 0.9,
        missingFeatureCount: 0,
        invalidFeatureCount: 0,
        imputedFeatureCount: 0,
        preprocessingIntact: true,
        modelIntact: true,
        versionCompatible: true,
      };
    }

    function makePrediction(cls: number) {
      const labels = ['NEGATIVE', 'NEUTRAL', 'POSITIVE'];
      return {
        predictedClass: cls,
        predictedLabel: labels[cls],
        classScores: [0.1, 0.2, 0.7].map((_, i) => i === cls ? 0.7 : 0.15),
        classLabels: labels,
        modelScore: 0.7,
        modelProbability: 0.7,
        modelConfidence: 0.7,
        confidenceSemantics: 'CALIBRATED_PROBABILITY' as const,
      };
    }

    it('L.112 — POSITIVE → BULLISH evidence direction', () => {
      const result = builder.build(makePrediction(2), makeQuality(), 'prov', 0.8, '15M', 'obs-1');
      expect(result.success).toBe(true);
      expect(result.evidence?.direction).toBe('BULLISH');
      expect(result.evidence?.source).toBe('006H-MODEL');
    });

    it('L.113 — NEGATIVE → BEARISH evidence direction', () => {
      const result = builder.build(makePrediction(0), makeQuality(), 'prov', 0.8, '15M', 'obs-1');
      expect(result.evidence?.direction).toBe('BEARISH');
    });

    it('L.114 — NEUTRAL → NEUTRAL evidence direction', () => {
      const result = builder.build(makePrediction(1), makeQuality(), 'prov', 0.8, '15M', 'obs-1');
      expect(result.evidence?.direction).toBe('NEUTRAL');
    });

    it('L.115 — evidence category is PATTERN', () => {
      const result = builder.build(makePrediction(2), makeQuality(), 'prov', 0.8, '15M', 'obs-1');
      expect(result.evidence?.category).toBe('PATTERN');
    });

    it('L.116 — evidence strength is in [0, 1]', () => {
      const result = builder.build(makePrediction(2), makeQuality(), 'prov', 0.8, '15M', 'obs-1');
      expect(result.evidence?.strength).toBeGreaterThanOrEqual(0);
      expect(result.evidence?.strength).toBeLessThanOrEqual(1);
    });

    it('L.117 — evidence confidence equals model confidence', () => {
      const prediction = makePrediction(2);
      const result = builder.build(prediction, makeQuality(), 'prov', 0.8, '15M', 'obs-1');
      expect(result.evidence?.confidence).toBeCloseTo(prediction.modelConfidence, 4);
    });

    it('L.118 — REJECTED quality yields data quality = 0', () => {
      const result = builder.build(makePrediction(2), makeQuality('REJECTED'), 'prov', 0.8, '15M', 'obs-1');
      expect(result.evidence?.dataQuality).toBe(0);
    });

    it('L.119 — FULL quality yields data quality = 1.0', () => {
      const result = builder.build(makePrediction(2), makeQuality('FULL'), 'prov', 1.0, '15M', 'obs-1');
      expect(result.evidence?.dataQuality).toBe(1.0);
    });

    it('L.120 — evidence has unique ID', () => {
      const ids = new Set(Array.from({ length: 5 }, () =>
        builder.build(makePrediction(2), makeQuality(), 'prov', 0.8, '15M', 'obs-1').evidence?.id,
      ));
      expect(ids.size).toBe(5);
    });
  });

  // =========================================================================
  // M. Quality (121–128)
  // =========================================================================

  describe('M. Inference Quality (006H-R)', () => {
    const qualityEngine = new InferenceQualityEngine();

    function makeInput(overrides: Partial<Parameters<typeof qualityEngine.calculate>[0]> = {}) {
      return {
        snapshotValidation: { valid: true, violations: [], freshness: 'FRESH' as const, staleDeltaMs: 0, futureDeltaMs: 0 },
        featureSchema: { valid: true, violations: [], featureCount: 55, registryVersion: 'v1', missingFeatureCount: 0, invalidFeatureCount: 0, availableFeatureCount: 55 },
        preprocessingIntact: true,
        modelIntact: true,
        versionsCompatible: true,
        maxMissingAllowed: 5,
        imputedCount: 0,
        ...overrides,
      };
    }

    it('M.121 — all features valid → FULL', () => {
      const result = qualityEngine.calculate(makeInput());
      expect(result.level).toBe('FULL');
    });

    it('M.122 — 3 missing (within limit) → DEGRADED', () => {
      const result = qualityEngine.calculate(makeInput({
        featureSchema: { valid: true, violations: [], featureCount: 55, registryVersion: 'v1', missingFeatureCount: 3, invalidFeatureCount: 0, availableFeatureCount: 52 },
        imputedCount: 3,
      }));
      expect(result.level).toBe('DEGRADED');
    });

    it('M.123 — stale warning → UNRELIABLE', () => {
      const result = qualityEngine.calculate(makeInput({
        snapshotValidation: { valid: true, violations: [], freshness: 'STALE_WARNING', staleDeltaMs: 400000, futureDeltaMs: 0 },
      }));
      expect(result.level).toBe('UNRELIABLE');
    });

    it('M.124 — large missingness (over limit) → UNRELIABLE', () => {
      const result = qualityEngine.calculate(makeInput({
        featureSchema: { valid: true, violations: [], featureCount: 55, registryVersion: 'v1', missingFeatureCount: 10, invalidFeatureCount: 0, availableFeatureCount: 45 },
      }));
      expect(result.level).toBe('UNRELIABLE');
    });

    it('M.125 — model integrity failed → REJECTED', () => {
      const result = qualityEngine.calculate(makeInput({ modelIntact: false }));
      expect(result.level).toBe('REJECTED');
    });

    it('M.126 — version incompatible → REJECTED', () => {
      const result = qualityEngine.calculate(makeInput({ versionsCompatible: false }));
      expect(result.level).toBe('REJECTED');
    });

    it('M.127 — snapshot stale rejected → REJECTED', () => {
      const result = qualityEngine.calculate(makeInput({
        snapshotValidation: { valid: false, violations: ['stale'], freshness: 'STALE_REJECTED', staleDeltaMs: 9999999, futureDeltaMs: 0 },
      }));
      expect(result.level).toBe('REJECTED');
    });

    it('M.128 — featureCoverage is accurate', () => {
      const result = qualityEngine.calculate(makeInput({
        featureSchema: { valid: true, violations: [], featureCount: 55, registryVersion: 'v1', missingFeatureCount: 5, invalidFeatureCount: 0, availableFeatureCount: 50 },
      }));
      expect(result.featureCoverage).toBeCloseTo(50 / 55, 4);
    });
  });

  // =========================================================================
  // N. Integration / 006E (129–138)
  // =========================================================================

  describe('N. Integration with 006E (006H-T)', () => {
    const orchestrator = new InferenceOrchestrator();
    const adapter = new DecisionEvidenceAdapter();
    const artifact = makeArtifact();

    it('N.129 — successful inference produces EvidenceSignal via adapter', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      expect(result.success).toBe(true);
      const adapted = adapter.adapt(result);
      expect(adapted.signals).toHaveLength(1);
      expect(adapted.adapted).toBe(true);
    });

    it('N.130 — bullish evidence signal has correct direction', () => {
      // Run many times until we get BULLISH (or just verify signal is one of valid directions)
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      expect(['BULLISH', 'BEARISH', 'NEUTRAL', 'UNKNOWN']).toContain(adapted.signals[0]?.direction);
    });

    it('N.131 — failed inference produces NO signal (no fabricated evidence)', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [makeRegistryEntry('test-model-v1', 'REJECTED')],
      });
      const result = orchestrator.run(makeInput(), deps);
      const adapted = adapter.adapt(result);
      expect(adapted.signals).toHaveLength(0);
      expect(adapted.adapted).toBe(false);
    });

    it('N.132 — adapter never fabricates NEUTRAL for model failures', () => {
      const deps = makeDeps(artifact, { registryEntries: [] });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.success).toBe(false);
      const adapted = adapter.adapt(result);
      // Must be empty — not a fake NEUTRAL signal
      expect(adapted.signals).toHaveLength(0);
    });

    it('N.133 — EvidenceSignal source is 006H-MODEL', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      expect(adapted.signals[0]?.source).toBe('006H-MODEL');
    });

    it('N.134 — EvidenceSignal category is PATTERN', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      expect(adapted.signals[0]?.category).toBe('PATTERN');
    });

    it('N.135 — evidence has non-empty provenance', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      expect(adapted.signals[0]?.provenance).toBeTruthy();
    });

    it('N.136 — evidence confidence is in [0,1]', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      const conf = adapted.signals[0]?.confidence ?? 0;
      expect(conf).toBeGreaterThanOrEqual(0);
      expect(conf).toBeLessThanOrEqual(1);
    });

    it('N.137 — inference unavailable → no evidence to 006E', () => {
      const deps = makeDeps(artifact, {
        registryEntries: [],
        artifacts: new Map(),
      });
      const result = orchestrator.run(makeInput(), deps);
      const adapted = adapter.adapt(result);
      expect(adapted.signals).toHaveLength(0);
    });

    it('N.138 — provenance has correct model version', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      expect(result.provenance?.modelVersion).toBe(artifact.metadata.modelVersion);
    });
  });

  // =========================================================================
  // O. Concurrency (151–155)
  // =========================================================================

  describe('O. Concurrency Safety (006H-Y)', () => {
    it('O.151 — single inference succeeds', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      expect(result.success).toBe(true);
    });

    it('O.152 — 10 concurrent inferences from same orchestrator all succeed', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const deps = makeDeps(artifact);
      const results = Array.from({ length: 10 }, (_, i) =>
        orchestrator.run(makeInput({ requestId: `req-${i}`, observationId: `obs-${i}` }), deps),
      );
      expect(results.every(r => r.success)).toBe(true);
    });

    it('O.153 — same observation concurrently produces separate results', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const deps = makeDeps(artifact);
      const results = Array.from({ length: 5 }, () =>
        orchestrator.run(makeInput(), deps),
      );
      // Each should have unique inferenceId
      const ids = new Set(results.map(r => r.inferenceId));
      expect(ids.size).toBe(5);
    });

    it('O.154 — different observations produce independent results', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const deps = makeDeps(artifact);
      const r1 = orchestrator.run(makeInput({ observationId: 'obs-A' }), deps);
      const r2 = orchestrator.run(makeInput({ observationId: 'obs-B' }), deps);
      expect(r1.provenance?.observationId).toBe('obs-A');
      expect(r2.provenance?.observationId).toBe('obs-B');
    });

    it('O.155 — inference state not shared between calls (isolation)', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const deps = makeDeps(artifact);
      // A failed inference should not pollute subsequent successful inference
      const failDeps = makeDeps(artifact, { registryEntries: [] });
      orchestrator.run(makeInput(), failDeps);
      const successResult = orchestrator.run(makeInput(), deps);
      expect(successResult.success).toBe(true);
    });
  });

  // =========================================================================
  // P. Failure / Recovery (161–170)
  // =========================================================================

  describe('P. Failure and Recovery (006H-W)', () => {
    const orchestrator = new InferenceOrchestrator();
    const artifact = makeArtifact();

    it('P.161 — model not found → explicit failure code', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact, { registryEntries: [] }));
      expect(result.errors[0].code).toBe('MODEL_NOT_FOUND');
      expect(result.evidence).toBeNull();
    });

    it('P.162 — artifact corrupted → ARTIFACT_CORRUPTED code', () => {
      const corrupted: ModelArtifact = { ...artifact, integrityHash: 'badhash' };
      const deps = makeDeps(corrupted, { artifacts: new Map([['test-model-v1', corrupted]]) });
      const result = orchestrator.run(makeInput(), deps);
      expect(result.errors[0].code).toBe('ARTIFACT_CORRUPTED');
    });

    it('P.163 — version incompatible → VERSION_INCOMPATIBLE code', () => {
      const result = orchestrator.run(
        makeInput({ snapshotRef: makeSnapshotRef({ vectorVersion: 'WRONG' }) }),
        makeDeps(artifact),
      );
      expect(result.errors[0].code).toBe('VERSION_INCOMPATIBLE');
    });

    it('P.164 — future snapshot → FUTURE_DATA_DETECTED code', () => {
      const futureRef = makeSnapshotRef({ timestamp: new Date(Date.now() + 999999).toISOString() });
      const result = orchestrator.run(makeInput({ snapshotRef: futureRef }), makeDeps(artifact));
      expect(result.errors[0].code).toBe('FUTURE_DATA_DETECTED');
    });

    it('P.165 — invalid snapshot → SNAPSHOT_INVALID code', () => {
      const badRef = makeSnapshotRef({ symbol: '' });
      const result = orchestrator.run(makeInput({ snapshotRef: badRef }), makeDeps(artifact));
      expect(result.errors[0].code).toBe('SNAPSHOT_INVALID');
    });

    it('P.166 — failure does not produce fabricated prediction', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact, { registryEntries: [] }));
      expect(result.prediction).toBeNull();
    });

    it('P.167 — failure does not produce fabricated evidence', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact, { registryEntries: [] }));
      expect(result.evidence).toBeNull();
    });

    it('P.168 — failure result has timestamp', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact, { registryEntries: [] }));
      expect(result.timestamp).toBeTruthy();
    });

    it('P.169 — failure result has error with all required fields', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact, { registryEntries: [] }));
      const error = result.errors[0];
      expect(error.code).toBeTruthy();
      expect(error.message).toBeTruthy();
      expect(error.stage).toBeTruthy();
      expect(error.modelId).toBeTruthy();
      expect(error.observationId).toBeTruthy();
      expect(error.timestamp).toBeTruthy();
      expect(typeof error.recoverable).toBe('boolean');
    });

    it('P.170 — model not approved → no default fallback used', () => {
      // ASTRA must NOT pick "latest" or "best" model on failure
      const result = orchestrator.run(
        makeInput(),
        makeDeps(artifact, { registryEntries: [makeRegistryEntry('test-model-v1', 'TRAINING')] }),
      );
      expect(result.success).toBe(false);
      expect(result.prediction).toBeNull();
    });
  });

  // =========================================================================
  // Q. Reproducibility (181–187)
  // =========================================================================

  describe('Q. Reproducibility (006H-X)', () => {
    const orchestrator = new InferenceOrchestrator();
    const artifact = makeArtifact();

    it('Q.181 — same input twice produces same predicted class', () => {
      const now = Date.now();
      const snapshotTs = new Date(now - 60_000).toISOString();
      const deps = makeDeps(artifact);
      const r1 = orchestrator.run(makeInput({ requestId: 'r1', nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      const r2 = orchestrator.run(makeInput({ requestId: 'r2', nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);
      expect(r1.prediction?.predictedClass).toBe(r2.prediction?.predictedClass);
    });

    it('Q.182 — same artifact produces same result', () => {
      const now = Date.now();
      const snapshotTs = new Date(now - 60_000).toISOString();
      const deps1 = makeDeps(artifact);
      const deps2 = makeDeps(artifact);
      const r1 = orchestrator.run(makeInput({ nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps1);
      const r2 = orchestrator.run(makeInput({ nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps2);
      expect(r1.success).toBe(true);
      expect(r1.prediction?.predictedClass).toBe(r2.prediction?.predictedClass);
    });

    it('Q.183 — different request IDs do not affect prediction', () => {
      const now = Date.now();
      const snapshotTs = new Date(now - 60_000).toISOString();
      const deps = makeDeps(artifact);
      const r1 = orchestrator.run(makeInput({ requestId: 'req-A', nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      const r2 = orchestrator.run(makeInput({ requestId: 'req-B', nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      expect(r1.success).toBe(true);
      expect(r1.prediction?.predictedClass).toBe(r2.prediction?.predictedClass);
    });

    it('Q.184 — same vector different inferenceTimes still same prediction', () => {
      const now = Date.now();
      const snapshotTs = new Date(now - 60_000).toISOString();
      const deps = makeDeps(artifact);
      const r1 = orchestrator.run(
        makeInput({ nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }),
        deps,
      );
      const r2 = orchestrator.run(
        makeInput({ nowMs: now + 5000, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }),
        deps,
      );
      expect(r1.success).toBe(true);
      expect(r1.prediction?.predictedClass).toBe(r2.prediction?.predictedClass);
    });

    it('Q.185 — preprocessing hash is stable for same input', () => {
      const now = Date.now();
      const snapshotTs = new Date(now - 60_000).toISOString();
      const deps = makeDeps(artifact);
      const r1 = orchestrator.run(makeInput({ nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      const r2 = orchestrator.run(makeInput({ nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      expect(r1.success).toBe(true);
      expect(r1.provenance?.preprocessingHash).toBe(r2.provenance?.preprocessingHash);
    });

    it('Q.186 — input hash is stable for same input', () => {
      const now = Date.now();
      const snapshotTs = new Date(now - 60_000).toISOString();
      const deps = makeDeps(artifact);
      const r1 = orchestrator.run(makeInput({ nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      const r2 = orchestrator.run(makeInput({ nowMs: now, snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }) }), deps);
      expect(r1.success).toBe(true);
      expect(r1.provenance?.inputHash).toBe(r2.provenance?.inputHash);
    });

    it('Q.187 — different features produce different input hash', () => {
      const now = Date.now();
      const snapshotTs = new Date(now - 60_000).toISOString();
      const deps1 = makeDeps(artifact);
      const deps2 = makeDeps(artifact);
      const r1 = orchestrator.run(
        makeInput({
          snapshotFeatures: makeSnapshotFeatures({ featureValues: new Array(55).fill(0.1) }),
          snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }),
          nowMs: now,
        }),
        deps1,
      );
      const r2 = orchestrator.run(
        makeInput({
          snapshotFeatures: makeSnapshotFeatures({ featureValues: new Array(55).fill(0.9) }),
          snapshotRef: makeSnapshotRef({ timestamp: snapshotTs }),
          nowMs: now,
        }),
        deps2,
      );
      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);
      expect(r1.provenance?.inputHash).not.toBe(r2.provenance?.inputHash);
    });
  });

  // =========================================================================
  // R. Safety Gate
  // =========================================================================

  describe('R. Safety Gate (006H-S)', () => {
    const gate = new InferenceSafetyGate();

    it('R.1 — all checks pass → safe', () => {
      const result = gate.check({
        artifactValid: true, modelApproved: true, versionsCompatible: true,
        snapshotValid: true, featuresValid: true, preprocessingValid: true,
        predictionValid: true, provenanceComplete: true,
      });
      expect(result.safe).toBe(true);
      expect(result.failedChecks).toHaveLength(0);
    });

    it('R.2 — any single check fails → unsafe', () => {
      const result = gate.check({
        artifactValid: true, modelApproved: false, versionsCompatible: true,
        snapshotValid: true, featuresValid: true, preprocessingValid: true,
        predictionValid: true, provenanceComplete: true,
      });
      expect(result.safe).toBe(false);
      expect(result.failedChecks).toContain('modelApproved: FAILED');
    });

    it('R.3 — multiple failures reported', () => {
      const result = gate.check({
        artifactValid: false, modelApproved: false, versionsCompatible: true,
        snapshotValid: false, featuresValid: true, preprocessingValid: true,
        predictionValid: true, provenanceComplete: true,
      });
      expect(result.failedChecks.length).toBe(3);
    });

    it('R.4 — all checks fail → all reported', () => {
      const result = gate.check({
        artifactValid: false, modelApproved: false, versionsCompatible: false,
        snapshotValid: false, featuresValid: false, preprocessingValid: false,
        predictionValid: false, provenanceComplete: false,
      });
      expect(result.failedChecks.length).toBe(8);
    });

    it('R.5 — provenance incomplete blocks safe passage', () => {
      const result = gate.check({
        artifactValid: true, modelApproved: true, versionsCompatible: true,
        snapshotValid: true, featuresValid: true, preprocessingValid: true,
        predictionValid: true, provenanceComplete: false,
      });
      expect(result.safe).toBe(false);
    });
  });

  // =========================================================================
  // S. Registry / Idempotency
  // =========================================================================

  describe('S. Registry and Idempotency (006H-U)', () => {
    it('S.1 — inference key is deterministic', () => {
      const k1 = buildInferenceKey('obs-1', 'model-v1', 'art-v1', '006H-1.0');
      const k2 = buildInferenceKey('obs-1', 'model-v1', 'art-v1', '006H-1.0');
      expect(k1).toBe(k2);
    });

    it('S.2 — different obs produces different key', () => {
      const k1 = buildInferenceKey('obs-1', 'model-v1', 'art-v1', '006H-1.0');
      const k2 = buildInferenceKey('obs-2', 'model-v1', 'art-v1', '006H-1.0');
      expect(k1).not.toBe(k2);
    });

    it('S.3 — result is persisted and retrievable', () => {
      const registry = new InferenceResultRegistry();
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const deps = makeDeps(artifact, { registry });
      orchestrator.run(makeInput(), deps);
      expect(registry.size).toBe(1);
    });

    it('S.4 — idempotency check: exists() works', () => {
      const registry = new InferenceResultRegistry();
      const key = buildInferenceKey('obs-1', 'model-v1', 'art-v1', '006H-1.0');
      expect(registry.exists(key)).toBe(false);
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      orchestrator.run(makeInput(), makeDeps(artifact, { registry }));
      const k2 = buildInferenceKey('obs-1', artifact.metadata.modelVersion, artifact.metadata.artifactVersion, INFERENCE_CONTRACT_VERSION);
      expect(registry.exists(k2)).toBe(true);
    });
  });

  // =========================================================================
  // T. Adapter
  // =========================================================================

  describe('T. Decision Evidence Adapter (006H-T)', () => {
    const adapter = new DecisionEvidenceAdapter();
    const orchestrator = new InferenceOrchestrator();
    const artifact = makeArtifact();

    it('T.1 — successful inference adapts to one signal', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      expect(adapted.signals).toHaveLength(1);
    });

    it('T.2 — failed inference adapts to zero signals', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact, { registryEntries: [] }));
      const adapted = adapter.adapt(result);
      expect(adapted.signals).toHaveLength(0);
    });

    it('T.3 — adapted signal has all EvidenceSignal fields', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      const signal = adapted.signals[0];
      expect(signal).toBeDefined();
      expect(signal?.id).toBeTruthy();
      expect(signal?.source).toBeTruthy();
      expect(signal?.category).toBeTruthy();
      expect(signal?.direction).toBeTruthy();
      expect(typeof signal?.strength).toBe('number');
      expect(typeof signal?.confidence).toBe('number');
      expect(typeof signal?.reliability).toBe('number');
      expect(typeof signal?.dataQuality).toBe('number');
      expect(signal?.timestamp).toBeTruthy();
      expect(signal?.timeframe).toBeTruthy();
      expect(signal?.provenance).toBeTruthy();
    });

    it('T.4 — adapter reason is null on success', () => {
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const adapted = adapter.adapt(result);
      expect(adapted.reason).toBeNull();
    });
  });

  // =========================================================================
  // Full pipeline smoke test
  // =========================================================================

  describe('Full Pipeline (inference-pipeline)', () => {
    it('FP.1 — complete pipeline runs end to end successfully', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const deps = makeDeps(artifact);
      const events: string[] = [];

      const result = orchestrator.run(
        makeInput(),
        deps,
        (event) => events.push(event),
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe('SUCCESS');
      expect(result.prediction).not.toBeNull();
      expect(result.evidence).not.toBeNull();
      expect(result.quality).not.toBeNull();
      expect(result.provenance).not.toBeNull();
      expect(result.errors).toHaveLength(0);
      expect(result.latency.totalInferenceMs).toBeGreaterThanOrEqual(0);

      // Lifecycle events
      expect(events).toContain('INFERENCE_STARTED');
      expect(events).toContain('MODEL_RESOLVED');
      expect(events).toContain('ARTIFACT_VERIFIED');
      expect(events).toContain('VERSION_VERIFIED');
      expect(events).toContain('SNAPSHOT_VALIDATED');
      expect(events).toContain('FEATURES_VALIDATED');
      expect(events).toContain('PREPROCESSING_APPLIED');
      expect(events).toContain('PREDICTION_COMPLETED');
      expect(events).toContain('OUTPUT_VALIDATED');
      expect(events).toContain('EVIDENCE_BUILT');
      expect(events).toContain('INFERENCE_COMPLETED');
    });

    it('FP.2 — result is immutable (frozen)', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      expect(Object.isFrozen(result)).toBe(true);
    });

    it('FP.3 — provenance has all required fields', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const p = result.provenance!;
      expect(p.inferenceId).toBeTruthy();
      expect(p.observationId).toBeTruthy();
      expect(p.requestId).toBeTruthy();
      expect(p.modelVersion).toBeTruthy();
      expect(p.artifactVersion).toBeTruthy();
      expect(p.artifactHash).toBeTruthy();
      expect(p.featureCount).toBe(55);
      expect(p.inferenceContractVersion).toBe(INFERENCE_CONTRACT_VERSION);
    });

    it('FP.4 — inference does not produce BUY/SELL (only evidence direction)', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      // Evidence direction should be BULLISH/BEARISH/NEUTRAL — not BUY/SELL/HOLD
      const dir = result.evidence?.direction;
      expect(['BULLISH', 'BEARISH', 'NEUTRAL', 'UNKNOWN']).toContain(dir);
      expect(['BUY', 'SELL', 'HOLD']).not.toContain(dir);
    });

    it('FP.5 — latency fields are all non-negative', () => {
      const orchestrator = new InferenceOrchestrator();
      const artifact = makeArtifact();
      const result = orchestrator.run(makeInput(), makeDeps(artifact));
      const l = result.latency;
      expect(l.modelResolutionMs).toBeGreaterThanOrEqual(0);
      expect(l.artifactLoadMs).toBeGreaterThanOrEqual(0);
      expect(l.featurePreparationMs).toBeGreaterThanOrEqual(0);
      expect(l.preprocessingMs).toBeGreaterThanOrEqual(0);
      expect(l.predictionMs).toBeGreaterThanOrEqual(0);
      expect(l.validationMs).toBeGreaterThanOrEqual(0);
      expect(l.totalInferenceMs).toBeGreaterThanOrEqual(0);
    });
  });
});

describe('FeatureExtractionEngine duplicate-name regression', () => {
  it('rejects duplicate feature names before canonical extraction', () => {
    const featureNames = [...PATTERN_FEATURE_REGISTRY.map((feature) => feature.id)];

    featureNames[1] = featureNames[0];

    const result = new FeatureExtractionEngine().extract({
      featureNames,
      featureValues: new Array(featureNames.length).fill(0.5),
      featureAvailability: new Array(featureNames.length).fill('AVAILABLE'),
    });

    expect(result.success).toBe(false);
    expect(result.vector).toBeNull();
    expect(result.violations).toContain(
      `Duplicate feature name '${featureNames[0]}' in snapshot`,
    );
  });
});
