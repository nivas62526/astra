/**
 * ASTRA 006K — Orchestration Full Test Suite
 *
 * Covers: 006K-A (contract), 006K-B (schema), 006K-K (orchestrator)
 * Scenarios: normal, DEGRADED, REJECTED, failure isolation, determinism, integrity
 */

import { Test } from '@nestjs/testing';

import {
  ORCHESTRATION_CONTRACT_VERSION,
  ORCHESTRATION_SCHEMA_VERSION,
  ORCHESTRATION_RESULT_VERSION,
  ORCHESTRATION_STAGES,
  ORCHESTRATION_STATUSES,
  ORCHESTRATION_FAILURE_CODES,
  ORCHESTRATION_REQUIRED_FEATURE_CONTRACT,
  ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION,
  ORCHESTRATION_REQUIRED_INFERENCE_VERSION,
  ORCHESTRATION_REQUIRED_SIMILARITY_VERSION,
  ORCHESTRATION_REQUIRED_INTEGRATION_VERSION,
  ORCHESTRATION_REQUIRED_DECISION_VERSION,
  OrchestrationRequest,
} from './orchestration.types';

import { OrchestrationSchemaService } from './orchestration.schema';
import { OrchestrationService }       from './orchestration.service';

import { FeatureExtractionEngine }   from '../inference/engines/feature-extraction.engine';
import { InferenceOrchestrator }     from '../inference/engines/inference-orchestrator';
import { HistoricalPatternSimilarityService } from '../similarity/historical-pattern-similarity.service';
import { ScenarioIntegrationService }         from '../scenario-integration/scenario-integration.service';
import { ScenarioIntegrationSchemaService }   from '../scenario-integration/scenario-integration.schema';
import { IntegrationCompatibilityService }    from '../scenario-integration/compatibility/integration-compatibility.service';
import { IntegrationSafetyService }           from '../scenario-integration/safety/integration-safety.service';
import { HistoricalEvidenceAdapter }          from '../scenario-integration/adapters/historical-evidence.adapter';
import { HistoricalMatchAdapter }             from '../scenario-integration/adapters/historical-match.adapter';
import { EvidenceIntegrationService }         from '../scenario-integration/integration/evidence-integration.service';
import { DecisionPipeline }                   from '../decision/decision-pipeline';

import { createPatternObservationFixture } from '../memory/pattern-memory.fixture';
import { PATTERN_FEATURE_CONTRACT_VERSION, PATTERN_SNAPSHOT_VERSION } from '../features/pattern-feature.types';
import { INFERENCE_CONTRACT_VERSION, InferenceResult } from '../inference/inference.types';
import { SIMILARITY_CONTRACT_VERSION, HistoricalSimilarityResult } from '../similarity/similarity.types';

import {
  ModelArtifact, ModelArtifactMetadata,
  ModelRegistryEntry, TRAINING_ARTIFACT_VERSION,
} from '../training/training.types';
import { InferenceOrchestratorDependencies } from '../inference/engines/inference-orchestrator';
import { InferenceResultRegistry }           from '../inference/registry/inference-result.registry';

// Minimal LogisticRegression provider for test inference
import { LogisticRegressionProvider } from '../training/engines/model-provider';

const NOW = '2026-10-06T17:30:00.000Z';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function makeSnap(overrides: Record<string, any> = {}) {
  return createPatternObservationFixture({
    identity: {
      symbol: 'RELIANCE', exchange: 'NSE', assetType: 'EQUITY',
      currency: 'INR', timeframe: '5M', timestamp: '2026-10-06T17:00:00.000Z',
      source: 'fixture.market',
    } as any,
    ...overrides,
  });
}

function makeArtifactMeta(): ModelArtifactMetadata {
  return {
    modelVersion: 'test-model-v1',
    artifactVersion: TRAINING_ARTIFACT_VERSION,
    modelType: 'LOGISTIC_REGRESSION',
    contractVersion: '006F-1.0',
    evaluationVersion: '006G-ARTIFACT-1',
    featureVectorVersion: '006A-VECTOR-1',
    featureVocabularyVersion: '006B-FEATURE-REGISTRY-1',
    snapshotVersion: PATTERN_SNAPSHOT_VERSION,
    status: 'APPROVED',
    approvedAt: NOW,
    trainedAt: NOW,
    createdAt: NOW,
    featureCount: 55,
    classCount: 3,
    classLabels: ['BULLISH', 'NEUTRAL', 'BEARISH'],
    trainingSampleCount: 1000,
    validationAccuracy: 0.72,
    reliability: 0.75,
  } as any;
}

function makeArtifact(): ModelArtifact {
  return {
    metadata: makeArtifactMeta(),
    modelData: { weights: [], bias: 0, classes: ['BULLISH', 'NEUTRAL', 'BEARISH'] },
    featureNames: [],
    featureMeans: new Array(55).fill(0),
    featureStds:  new Array(55).fill(1),
    preprocessingVersion: '006H-PRE-1',
    integrityHash: 'test-hash',
  } as any;
}

function makeRegistryEntry(
  modelVersion: string,
  status: 'APPROVED' | 'PENDING' | 'RETIRED' = 'APPROVED',
): ModelRegistryEntry {
  return {
    modelVersion,
    artifactVersion: TRAINING_ARTIFACT_VERSION,
    status,
    registeredAt: NOW,
    approvedAt: status === 'APPROVED' ? NOW : undefined,
  } as any;
}

function makeDeps(): InferenceOrchestratorDependencies {
  const artifact = makeArtifact();
  const artifacts = new Map<string, ModelArtifact>();
  artifacts.set('test-model-v1', artifact);
  return {
    registryEntries: [makeRegistryEntry('test-model-v1', 'APPROVED')],
    artifacts,
    modelProviderFactory: () => new LogisticRegressionProvider(),
    config: {
      configVersion: '006H-RESULT-1',
      staleFreshnessMs: 5 * 60 * 1000,
      rejectedFreshnessMs: 30 * 60 * 1000,
      maxMissingFeaturesAllowed: 5,
      requireApprovedModel: true,
      requireIntegrityVerification: true,
      requireVersionCompatibility: true,
      defaultConfidenceSemantics: 'UNCALIBRATED_SCORE',
      safeFailureOnUnavailable: true,
    },
    registry: new InferenceResultRegistry(),
  };
}

function makeRequest(overrides: Partial<OrchestrationRequest> = {}): OrchestrationRequest {
  const snap = makeSnap();
  return Object.freeze({
    snapshot:          snap,
    observationId:     'obs-k-001',
    additionalEvidence: Object.freeze([]),
    inferenceDeps:     makeDeps(),
    inferenceSource:   'ASTRA_006K_TEST',
    evaluationVersion: '006G-ARTIFACT-1',
    modelVersion:      'test-model-v1',
    artifactVersion:   TRAINING_ARTIFACT_VERSION,
    currentRegime:     'TRENDING_BULLISH',
    keyLevels: { support: [2400, 2380], resistance: [2500, 2520], invalidation: 2350, confirmation: 2510 },
    riskContext: {
      highVolatility: false,
      lowLiquidity: false,
      conflictingSignals: false,
      insufficientHistory: false,
      staleData: false,
      missingFeatures: false,
      regimeTransition: false,
      eventRisk: false,
    },
    sourceSystems: Object.freeze(['ASTRA_006K']),
    requestId:         'orch-req-001',
    requestedAt:       NOW,
    ...overrides,
  });
}

// Unavailable 006I result (for DEGRADED testing)
const UNAVAIL_SIM: HistoricalSimilarityResult = Object.freeze({
  success: false, status: 'NO_HISTORY', similarityId: 'sim-na', requestId: 'req-na',
  evidence: null, failures: Object.freeze([]), timestamp: NOW,
  latency: { queryPreparationMs:0, compatibilityMs:0, qdrantSearchMs:0, rankingMs:0, outcomeAggregationMs:0, evidenceBuildMs:0, totalMs:0 },
});

// ---------------------------------------------------------------------------
// Module builders
// ---------------------------------------------------------------------------

async function buildModule(simOverride?: Partial<jest.Mocked<HistoricalPatternSimilarityService>>) {
  const simMock = {
    findSimilar: jest.fn().mockResolvedValue(UNAVAIL_SIM),
    ...simOverride,
  } as any;

  const mod = await Test.createTestingModule({
    providers: [
      OrchestrationSchemaService,
      OrchestrationService,
      FeatureExtractionEngine,
      InferenceOrchestrator,
      { provide: HistoricalPatternSimilarityService, useValue: simMock },
      ScenarioIntegrationSchemaService,
      IntegrationCompatibilityService,
      IntegrationSafetyService,
      HistoricalEvidenceAdapter,
      HistoricalMatchAdapter,
      EvidenceIntegrationService,
      DecisionPipeline,
      ScenarioIntegrationService,
    ],
  }).compile();

  return {
    service: mod.get(OrchestrationService),
    simMock,
  };
}

// ===========================================================================
// 006K-A: Contract constants
// ===========================================================================

describe('006K-A: Contract Constants', () => {
  it('ORCHESTRATION_CONTRACT_VERSION is 006K-1.0', () => { expect(ORCHESTRATION_CONTRACT_VERSION).toBe('006K-1.0'); });
  it('ORCHESTRATION_SCHEMA_VERSION is 006K-SCHEMA-1', () => { expect(ORCHESTRATION_SCHEMA_VERSION).toBe('006K-SCHEMA-1'); });
  it('ORCHESTRATION_RESULT_VERSION is 006K-RESULT-1', () => { expect(ORCHESTRATION_RESULT_VERSION).toBe('006K-RESULT-1'); });
  it('pinned to 006A-1.0', () => { expect(ORCHESTRATION_REQUIRED_FEATURE_CONTRACT).toBe('006A-1.0'); });
  it('pinned to 006B-SNAPSHOT-1', () => { expect(ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION).toBe('006B-SNAPSHOT-1'); });
  it('pinned to 006H-1.0', () => { expect(ORCHESTRATION_REQUIRED_INFERENCE_VERSION).toBe('006H-1.0'); });
  it('pinned to 006I-1.0', () => { expect(ORCHESTRATION_REQUIRED_SIMILARITY_VERSION).toBe('006I-1.0'); });
  it('pinned to 006J-1.0', () => { expect(ORCHESTRATION_REQUIRED_INTEGRATION_VERSION).toBe('006J-1.0'); });
  it('pinned to 006E-1.0', () => { expect(ORCHESTRATION_REQUIRED_DECISION_VERSION).toBe('006E-1.0'); });
  it('STAGES contains all 6 stages', () => {
    const expected = ['INPUT_VALIDATION','FEATURE_EXTRACTION','INFERENCE','HISTORICAL_SIMILARITY','SCENARIO_INTEGRATION','INTEGRITY'];
    for (const s of expected) { expect(ORCHESTRATION_STAGES).toContain(s); }
  });
  it('STATUSES contains all values', () => {
    for (const s of ['SUCCESS','DEGRADED','REJECTED','PIPELINE_FAILED']) { expect(ORCHESTRATION_STATUSES).toContain(s); }
  });
  it('FAILURE_CODES contains all required codes', () => {
    const required = ['REQUEST_INVALID','SNAPSHOT_INVALID','SNAPSHOT_VERSION_INCOMPATIBLE','FEATURE_EXTRACTION_FAILED','INFERENCE_UNAVAILABLE','INFERENCE_FAILED','SIMILARITY_UNAVAILABLE','SIMILARITY_FAILED','INTEGRATION_FAILED','INTEGRATION_REJECTED','PIPELINE_INTEGRITY_FAILED','PIPELINE_EXECUTION_FAILED'];
    for (const code of required) { expect(ORCHESTRATION_FAILURE_CODES).toContain(code); }
  });
});

// ===========================================================================
// 006K-B: Input schema validation
// ===========================================================================

describe('006K-B: OrchestrationSchemaService', () => {
  let schema: OrchestrationSchemaService;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ providers: [OrchestrationSchemaService] }).compile();
    schema = mod.get(OrchestrationSchemaService);
  });

  it('valid request passes', () => { expect(schema.validate(makeRequest()).valid).toBe(true); });
  it('empty requestId rejected', () => { expect(schema.validate(makeRequest({ requestId: '' })).valid).toBe(false); });
  it('empty observationId rejected', () => { expect(schema.validate(makeRequest({ observationId: '' })).valid).toBe(false); });
  it('invalid requestedAt rejected', () => { expect(schema.validate(makeRequest({ requestedAt: 'not-a-date' })).valid).toBe(false); });
  it('missing snapshot rejected', () => { expect(schema.validate(makeRequest({ snapshot: null as any })).valid).toBe(false); });
  it('wrong contractVersion rejected', () => {
    const bad = { ...makeSnap(), contractVersion: 'WRONG' as any };
    expect(schema.validate(makeRequest({ snapshot: bad as any })).valid).toBe(false);
  });
  it('wrong snapshotVersion rejected', () => {
    const snap = makeSnap();
    const bad = { ...snap, metadata: { ...snap.metadata, snapshotVersion: 'WRONG' as any } };
    expect(schema.validate(makeRequest({ snapshot: bad as any })).valid).toBe(false);
  });
  it('future snapshot timestamp rejected', () => {
    const snap = makeSnap();
    const bad = { ...snap, identity: { ...snap.identity, timestamp: '2030-01-01T00:00:00.000Z' } };
    expect(schema.validate(makeRequest({ snapshot: bad as any, requestedAt: NOW })).valid).toBe(false);
  });
  it('missing identity symbol rejected', () => {
    const snap = makeSnap();
    const bad = { ...snap, identity: { ...snap.identity, symbol: '' } };
    expect(schema.validate(makeRequest({ snapshot: bad as any })).valid).toBe(false);
  });
  it('missing inferenceDeps rejected', () => { expect(schema.validate(makeRequest({ inferenceDeps: null as any })).valid).toBe(false); });
  it('missing modelVersion rejected', () => { expect(schema.validate(makeRequest({ modelVersion: '' })).valid).toBe(false); });
  it('missing evaluationVersion rejected', () => { expect(schema.validate(makeRequest({ evaluationVersion: '' })).valid).toBe(false); });
  it('missing currentRegime rejected', () => { expect(schema.validate(makeRequest({ currentRegime: '' })).valid).toBe(false); });
  it('missing keyLevels rejected', () => { expect(schema.validate(makeRequest({ keyLevels: null as any })).valid).toBe(false); });
  it('missing riskContext rejected', () => { expect(schema.validate(makeRequest({ riskContext: null as any })).valid).toBe(false); });
  it('null additionalEvidence rejected', () => { expect(schema.validate(makeRequest({ additionalEvidence: null as any })).valid).toBe(false); });
  it('empty additionalEvidence is valid', () => { expect(schema.validate(makeRequest({ additionalEvidence: [] })).valid).toBe(true); });
  it('violations is always non-empty on failure', () => {
    const r = schema.validate(makeRequest({ requestId: '' }));
    expect(r.valid).toBe(false);
    expect(r.violations.length).toBeGreaterThan(0);
  });
  it('violations is empty on success', () => { expect(schema.validate(makeRequest()).violations).toHaveLength(0); });
});

// ===========================================================================
// 006K-K: Orchestration Service (full integration)
// ===========================================================================

describe('006K-K: OrchestrationService', () => {

  // ---- SUCCESS: no history (DEGRADED because 006I returns NO_HISTORY) ----

  describe('DEGRADED path (inference succeeds, no history)', () => {
    let service: OrchestrationService;

    beforeEach(async () => {
      const m = await buildModule();
      service = m.service;
    });

    it('returns DEGRADED when 006I has no history', async () => {
      const r = await service.execute(makeRequest());
      expect(r.status).toBe('DEGRADED');
      expect(r.success).toBe(true);
    });

    it('decision is present on DEGRADED', async () => {
      const r = await service.execute(makeRequest());
      expect(r.integrationResult).not.toBeNull();
      expect(r.decision).toBeDefined();
    });

    it('integrationId is a UUID', async () => {
      const r = await service.execute(makeRequest());
      expect(r.orchestrationId).toMatch(/^[0-9a-f-]{36}$/i);
    });

    it('requestId echoed', async () => {
      const r = await service.execute(makeRequest({ requestId: 'orch-xyz' }));
      expect(r.requestId).toBe('orch-xyz');
    });

    it('observationId echoed', async () => {
      const r = await service.execute(makeRequest({ observationId: 'obs-test-42' }));
      expect(r.observationId).toBe('obs-test-42');
    });

    it('latencyMs is >= 0', async () => {
      expect((await service.execute(makeRequest())).latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('provenance.orchestrationContractVersion is 006K-1.0', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.orchestrationContractVersion).toBe('006K-1.0');
    });

    it('provenance.inferenceVersion is 006H-1.0', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.inferenceVersion).toBe('006H-1.0');
    });

    it('provenance.similarityVersion is 006I-1.0', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.similarityVersion).toBe('006I-1.0');
    });

    it('provenance.stages has all 6 stages', async () => {
      const r = await service.execute(makeRequest());
      const stageNames = r.provenance.stages.map(s => s.stage);
      for (const s of ['INPUT_VALIDATION','FEATURE_EXTRACTION','INFERENCE','HISTORICAL_SIMILARITY','SCENARIO_INTEGRATION','INTEGRITY']) {
        expect(stageNames).toContain(s);
      }
    });

    it('INPUT_VALIDATION stage is SUCCESS', async () => {
      const r = await service.execute(makeRequest());
      const v = r.provenance.stages.find(s => s.stage === 'INPUT_VALIDATION');
      expect(v?.status).toBe('SUCCESS');
    });

    it('failures array is always an array', async () => {
      expect(Array.isArray((await service.execute(makeRequest())).failures)).toBe(true);
    });
  });

  // ---- REJECTED path ----

  describe('REJECTED path', () => {
    let service: OrchestrationService;
    beforeEach(async () => { service = (await buildModule()).service; });

    it('empty requestId → REJECTED', async () => {
      const r = await service.execute(makeRequest({ requestId: '' }));
      expect(r.status).toBe('REJECTED');
      expect(r.success).toBe(false);
      expect(r.decision).toBeNull();
      expect(r.integrationResult).toBeNull();
    });

    it('empty observationId → REJECTED', async () => {
      const r = await service.execute(makeRequest({ observationId: '' }));
      expect(r.status).toBe('REJECTED');
    });

    it('null snapshot → REJECTED', async () => {
      const r = await service.execute(makeRequest({ snapshot: null as any }));
      expect(r.status).toBe('REJECTED');
    });

    it('REJECTED includes REQUEST_INVALID failure code', async () => {
      const r = await service.execute(makeRequest({ requestId: '' }));
      expect(r.failures.some(f => f.code === 'REQUEST_INVALID')).toBe(true);
    });

    it('REJECTED failures all non-recoverable', async () => {
      const r = await service.execute(makeRequest({ requestId: '' }));
      expect(r.failures.every(f => !f.recoverable)).toBe(true);
    });
  });

  // ---- DEGRADED: inference unavailable ----

  describe('DEGRADED path (inference model unavailable)', () => {
    it('no approved model → DEGRADED, decision still produced', async () => {
      const depsNoModel: InferenceOrchestratorDependencies = {
        ...makeDeps(),
        registryEntries: [],
        artifacts: new Map(),
      };
      const { service } = await buildModule();
      const r = await service.execute(makeRequest({ inferenceDeps: depsNoModel }));
      expect(r.status).toBe('DEGRADED');
      expect(r.success).toBe(true);
      expect(r.integrationResult).not.toBeNull();
    });

    it('INFERENCE_UNAVAILABLE or INFERENCE_FAILED in failures when model missing', async () => {
      const { service } = await buildModule();
      const r = await service.execute(makeRequest({
        inferenceDeps: { ...makeDeps(), registryEntries: [], artifacts: new Map() },
      }));
      const codes = r.failures.map(f => f.code);
      const hasInferenceFailure = codes.includes('INFERENCE_UNAVAILABLE') || codes.includes('INFERENCE_FAILED');
      expect(hasInferenceFailure).toBe(true);
    });

    it('inference failure is recoverable', async () => {
      const { service } = await buildModule();
      const r = await service.execute(makeRequest({
        inferenceDeps: { ...makeDeps(), registryEntries: [], artifacts: new Map() },
      }));
      const inferFail = r.failures.find(f => f.code === 'INFERENCE_UNAVAILABLE' || f.code === 'INFERENCE_FAILED');
      expect(inferFail?.recoverable).toBe(true);
    });
  });

  // ---- DEGRADED: similarity unavailable ----

  describe('DEGRADED path (similarity unavailable)', () => {
    it('UNAVAILABLE from 006I → DEGRADED', async () => {
      const unavail: HistoricalSimilarityResult = { ...UNAVAIL_SIM, status: 'UNAVAILABLE' };
      const { service } = await buildModule({ findSimilar: jest.fn().mockResolvedValue(unavail) });
      const r = await service.execute(makeRequest());
      expect(r.status).toBe('DEGRADED');
      expect(r.integrationResult).not.toBeNull();
    });

    it('similarity exception → DEGRADED (pipeline does not crash)', async () => {
      const { service } = await buildModule({
        findSimilar: jest.fn().mockRejectedValue(new Error('Qdrant offline')),
      });
      const r = await service.execute(makeRequest());
      expect(r.status).toBe('DEGRADED');
      expect(r.integrationResult).not.toBeNull();
    });

    it('SIMILARITY_FAILED code in failures when exception', async () => {
      const { service } = await buildModule({
        findSimilar: jest.fn().mockRejectedValue(new Error('network error')),
      });
      const r = await service.execute(makeRequest());
      expect(r.failures.some(f => f.code === 'SIMILARITY_FAILED')).toBe(true);
    });
  });

  // ---- Provenance chain ----

  describe('Provenance', () => {
    let service: OrchestrationService;
    beforeEach(async () => { service = (await buildModule()).service; });

    it('provenance.symbol matches snapshot', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.symbol).toBe('RELIANCE');
    });

    it('provenance.timeframe matches snapshot', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.timeframe).toBe('5M');
    });

    it('provenance.currentRegime matches request', async () => {
      const r = await service.execute(makeRequest({ currentRegime: 'RANGING' }));
      expect(r.provenance.currentRegime).toBe('RANGING');
    });

    it('provenance.requestId matches request', async () => {
      const r = await service.execute(makeRequest({ requestId: 'my-req' }));
      expect(r.provenance.requestId).toBe('my-req');
    });

    it('provenance.featureContractVersion is 006A-1.0', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.featureContractVersion).toBe('006A-1.0');
    });

    it('provenance.snapshotVersion is 006B-SNAPSHOT-1', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.snapshotVersion).toBe('006B-SNAPSHOT-1');
    });

    it('all stage latencies are non-negative', async () => {
      const r = await service.execute(makeRequest());
      for (const s of r.provenance.stages) {
        expect(s.latencyMs).toBeGreaterThanOrEqual(0);
      }
    });

    it('stages have valid completedAt timestamps', async () => {
      const r = await service.execute(makeRequest());
      for (const s of r.provenance.stages) {
        expect(() => new Date(s.completedAt)).not.toThrow();
        expect(new Date(s.completedAt).getTime()).not.toBeNaN();
      }
    });
  });

  // ---- Integrity gate ----

  describe('Integrity gate', () => {
    let service: OrchestrationService;
    beforeEach(async () => { service = (await buildModule()).service; });

    it('decision.evidence scores are all in [0,1]', async () => {
      const r = await service.execute(makeRequest());
      const ev = r.decision?.evidence ?? [];
      for (const e of ev) {
        expect(e.strength).toBeGreaterThanOrEqual(0);    expect(e.strength).toBeLessThanOrEqual(1);
        expect(e.confidence).toBeGreaterThanOrEqual(0);  expect(e.confidence).toBeLessThanOrEqual(1);
        expect(e.reliability).toBeGreaterThanOrEqual(0); expect(e.reliability).toBeLessThanOrEqual(1);
        expect(e.dataQuality).toBeGreaterThanOrEqual(0); expect(e.dataQuality).toBeLessThanOrEqual(1);
      }
    });

    it('INTEGRITY stage is SUCCESS on valid run', async () => {
      const r = await service.execute(makeRequest());
      const s = r.provenance.stages.find(st => st.stage === 'INTEGRITY');
      expect(s?.status).toBe('SUCCESS');
    });

    it('pipelineResult.integrityValid is true', async () => {
      const r = await service.execute(makeRequest());
      expect(r.integrationResult?.pipelineResult?.integrityValid).toBe(true);
    });
  });

  // ---- Determinism ----

  describe('Determinism', () => {
    let service: OrchestrationService;
    beforeEach(async () => { service = (await buildModule()).service; });

    it('same request twice → same status', async () => {
      const req = makeRequest({ requestId: 'det-001' });
      const [r1, r2] = await Promise.all([service.execute(req), service.execute(req)]);
      expect(r1.status).toBe(r2.status);
    });

    it('same request 5 times → same decision direction', async () => {
      const req = makeRequest({ requestId: 'det-002' });
      const results = await Promise.all(Array.from({length:5}, () => service.execute(req)));
      const directions = results.map(r => r.decision?.direction);
      expect(new Set(directions).size).toBe(1);
    });

    it('same request → same evidence count', async () => {
      const req = makeRequest({ requestId: 'det-003' });
      const [r1, r2] = await Promise.all([service.execute(req), service.execute(req)]);
      expect(r1.decision?.evidence.length).toBe(r2.decision?.evidence.length);
    });
  });

  // ---- Stage failure provenance ----

  describe('Stage failure provenance', () => {
    it('INFERENCE stage DEGRADED has failureCode', async () => {
      const { service } = await buildModule();
      const r = await service.execute(makeRequest({
        inferenceDeps: { ...makeDeps(), registryEntries: [], artifacts: new Map() },
      }));
      const inferStage = r.provenance.stages.find(s => s.stage === 'INFERENCE');
      expect(inferStage?.status).toBe('DEGRADED');
      expect(inferStage?.failureCode).not.toBeNull();
    });

    it('HISTORICAL_SIMILARITY stage DEGRADED when no history', async () => {
      const { service } = await buildModule();
      const r = await service.execute(makeRequest());
      const simStage = r.provenance.stages.find(s => s.stage === 'HISTORICAL_SIMILARITY');
      expect(simStage?.status).toBe('DEGRADED');
    });

    it('all stages have stage name', async () => {
      const { service } = await buildModule();
      const r = await service.execute(makeRequest());
      for (const s of r.provenance.stages) {
        expect(ORCHESTRATION_STAGES).toContain(s.stage);
      }
    });
  });

  // ---- Result shape ----

  describe('Result shape', () => {
    let service: OrchestrationService;
    beforeEach(async () => { service = (await buildModule()).service; });

    it('result is frozen', async () => {
      const r = await service.execute(makeRequest());
      expect(Object.isFrozen(r)).toBe(true);
    });

    it('failures is always an array', async () => {
      const r = await service.execute(makeRequest());
      expect(Array.isArray(r.failures)).toBe(true);
    });

    it('provenance.stages is always populated', async () => {
      const r = await service.execute(makeRequest());
      expect(r.provenance.stages.length).toBeGreaterThan(0);
    });

    it('timestamp is valid ISO string', async () => {
      const r = await service.execute(makeRequest());
      expect(new Date(r.timestamp).getTime()).not.toBeNaN();
    });
  });
});
