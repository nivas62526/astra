/**
 * ASTRA 006I-N -- Full Test Suite
 *
 * Tests all 006I stages:
 *   006I-A: Contract constants
 *   006I-B: Schema validation
 *   006I-C: Query builder + leakage
 *   006I-D: Compatibility gate
 *   006I-F: Scoring (vector, feature, semantic)
 *   006I-G: Ranking + determinism
 *   006I-H: Outcome aggregation
 *   006I-I: Safety service
 *   006I-J: Evidence construction
 *   006I-N: Integration pipeline
 */

import { Test, TestingModule } from '@nestjs/testing';

import {
  SIMILARITY_CONTRACT_VERSION,
  SIMILARITY_SCHEMA_VERSION,
  SIMILARITY_RESULT_VERSION,
  SIMILARITY_REQUIRED_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_SNAPSHOT_VERSION,
  SIMILARITY_REQUIRED_VECTOR_VERSION,
  SIMILARITY_REQUIRED_VOCABULARY_VERSION,
  SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION,
  SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION,
  SIMILARITY_EXPECTED_VECTOR_SIZE,
  SIMILARITY_FAILURE_CODES,
  SIMILARITY_STATUSES,
  SIMILARITY_EVIDENCE_QUALITY_LEVELS,
  HistoricalSimilarityQuery,
  HistoricalSimilarityMatch,
} from './similarity.types';

import {
  createSimilarityQuery,
  validateSimilarityQuery,
  SIMILARITY_DEFAULTS,
} from './similarity-contract';

import { SimilaritySchemaService } from './similarity.schema';
import { SimilarityQueryBuilder } from './query/similarity-query.builder';
import {
  SimilarityCompatibilityService,
  QdrantSearchResult,
} from './compatibility/similarity-compatibility.service';
import { VectorSimilarityService }   from './scoring/vector-similarity.service';
import { FeatureSimilarityService }  from './scoring/feature-similarity.service';
import { SemanticSimilarityService } from './scoring/semantic-similarity.service';
import { SimilarityRankingService, ScoredCandidate } from './scoring/similarity-ranking.service';
import { HistoricalOutcomeAggregatorService } from './outcomes/historical-outcome-aggregator.service';
import { SimilaritySafetyService } from './safety/similarity-safety.service';
import { HistoricalSimilarityEvidenceService } from './evidence/historical-similarity-evidence.service';
import { HistoricalPatternSimilarityService } from './historical-pattern-similarity.service';
import { HistoricalCandidateRetrieverService } from './retrieval/historical-candidate-retriever.service';

import { createPatternObservationFixture } from '../memory/pattern-memory.fixture';
import { PATTERN_FEATURE_NAMES, PATTERN_FEATURE_COUNT, PATTERN_FEATURE_REGISTRY_VERSION } from '../features/pattern-feature.registry';
import { PATTERN_FEATURE_CONTRACT_VERSION, PATTERN_FEATURE_VECTOR_VERSION, PATTERN_SNAPSHOT_VERSION } from '../features/pattern-feature.types';
import { PATTERN_MEMORY_VECTOR_VERSION, HistoricalPatternMemoryRecord } from '../memory/pattern-memory.types';
import { QdrantService } from '../../../common/qdrant/qdrant.service';
import { PatternMemoryRepository } from '../memory/pattern-memory.repository';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function buildRecord(overrides: Partial<HistoricalPatternMemoryRecord> = {}): HistoricalPatternMemoryRecord {
  const obs = createPatternObservationFixture({
    identity: { symbol: 'RELIANCE', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR', timeframe: '5M', timestamp: '2026-09-01T10:00:00.000Z', source: 'fixture.market' } as any,
  });
  return {
    observationId:  overrides.observationId  ?? 'obs-001',
    observationKey: overrides.observationKey ?? 'key-001',
    identityHash:   overrides.identityHash   ?? 'hash-001',
    observation:    overrides.observation    ?? obs,
    identity:       overrides.identity       ?? obs.identity,
    storedAt:       overrides.storedAt       ?? '2026-09-01T10:05:00.000Z',
    vectorIndex:    overrides.vectorIndex    ?? { status: 'INDEXED', vectorVersion: PATTERN_MEMORY_VECTOR_VERSION, indexedAt: '2026-09-01T10:05:00.000Z' },
  } as HistoricalPatternMemoryRecord;
}

function buildValidQuery(overrides: Partial<HistoricalSimilarityQuery> = {}): HistoricalSimilarityQuery {
  const snapshot = createPatternObservationFixture({
    identity: { symbol: 'RELIANCE', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR', timeframe: '5M', timestamp: '2026-10-06T07:00:00.000Z', source: 'fixture.market' } as any,
  });
  return { snapshot, candidateLimit: 50, finalLimit: 10, minimumSimilarity: 0.70, requestId: 'req-test-001', requestedAt: '2026-10-06T08:00:00.000Z', filters: { timeframe: '5M', requireValidQuality: true }, ...overrides };
}

function buildPayload(overrides: Record<string, string | number | boolean> = {}) {
  return {
    observationId: 'obs-001', identityHash: 'hash-001', symbol: 'RELIANCE', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR', timeframe: '5M', observedAt: '2026-09-01T10:00:00.000Z', source: 'fixture.market',
    semanticFingerprintKey: 'TREND=BULLISH|MOMENTUM=BULLISH|VOLATILITY=NORMAL|VOLUME=ACCUMULATION|STRUCTURE=BULLISH|REGIME=TRENDING_BULLISH',
    qualityScore: 0.95, qualityValid: true,
    contractVersion: SIMILARITY_REQUIRED_CONTRACT_VERSION, snapshotVersion: SIMILARITY_REQUIRED_SNAPSHOT_VERSION,
    vectorVersion: SIMILARITY_REQUIRED_VECTOR_VERSION, featureVocabularyVersion: SIMILARITY_REQUIRED_VOCABULARY_VERSION,
    ...overrides,
  };
}

function buildQdrantResult(overrides: Record<string, string | number | boolean> = {}, score = 0.92): QdrantSearchResult {
  const p = buildPayload(overrides);
  return { id: p.observationId as string, score, payload: p as any };
}

// ===========================================================================
// 006I-A: Contract constants
// ===========================================================================

describe('006I-A: Similarity Contract Constants', () => {
  it('SIMILARITY_CONTRACT_VERSION is 006I-1.0', () => { expect(SIMILARITY_CONTRACT_VERSION).toBe('006I-1.0'); });
  it('SIMILARITY_SCHEMA_VERSION is 006I-SCHEMA-1', () => { expect(SIMILARITY_SCHEMA_VERSION).toBe('006I-SCHEMA-1'); });
  it('SIMILARITY_RESULT_VERSION is 006I-RESULT-1', () => { expect(SIMILARITY_RESULT_VERSION).toBe('006I-RESULT-1'); });

  it('upstream contract references match frozen sources', () => {
    expect(SIMILARITY_REQUIRED_CONTRACT_VERSION).toBe(PATTERN_FEATURE_CONTRACT_VERSION);
    expect(SIMILARITY_REQUIRED_SNAPSHOT_VERSION).toBe(PATTERN_SNAPSHOT_VERSION);
    expect(SIMILARITY_REQUIRED_VECTOR_VERSION).toBe(PATTERN_FEATURE_VECTOR_VERSION);
    expect(SIMILARITY_REQUIRED_VOCABULARY_VERSION).toBe(PATTERN_FEATURE_REGISTRY_VERSION);
  });

  it('memory contract references are correct', () => {
    expect(SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION).toBe('006C-1.0');
    expect(SIMILARITY_REQUIRED_MEMORY_VECTOR_VERSION).toBe('006C-VECTOR-1');
  });

  it('expected vector size is 55', () => {
    expect(SIMILARITY_EXPECTED_VECTOR_SIZE).toBe(55);
    expect(PATTERN_FEATURE_COUNT).toBe(55);
  });

  it('SIMILARITY_FAILURE_CODES covers all required codes', () => {
    const required = ['SIMILARITY_UNAVAILABLE','NO_COMPATIBLE_HISTORY','VECTOR_SCHEMA_INVALID','QUERY_VECTOR_INVALID','QDRANT_UNAVAILABLE','QDRANT_SEARCH_FAILED','HISTORICAL_RECORD_INVALID','OUTCOME_DATA_INVALID','VERSION_INCOMPATIBLE','CURRENT_SNAPSHOT_INVALID','SAFETY_GATE_FAILED','LEAKAGE_DETECTED'];
    for (const code of required) { expect(SIMILARITY_FAILURE_CODES).toContain(code); }
  });

  it('SIMILARITY_STATUSES covers all required values', () => {
    const required = ['SUCCESS','PARTIAL','UNAVAILABLE','NO_HISTORY','REJECTED'];
    for (const s of required) { expect(SIMILARITY_STATUSES).toContain(s); }
  });

  it('SIMILARITY_EVIDENCE_QUALITY_LEVELS covers all tiers', () => {
    const required = ['STRONG','MODERATE','WEAK','INSUFFICIENT','UNAVAILABLE'];
    for (const q of required) { expect(SIMILARITY_EVIDENCE_QUALITY_LEVELS).toContain(q); }
  });

  describe('createSimilarityQuery', () => {
    it('produces a query with defaults when no options provided', () => {
      const snapshot = createPatternObservationFixture();
      const query = createSimilarityQuery(snapshot);
      expect(query.candidateLimit).toBe(SIMILARITY_DEFAULTS.candidateLimit);
      expect(query.finalLimit).toBe(SIMILARITY_DEFAULTS.finalLimit);
      expect(query.minimumSimilarity).toBe(SIMILARITY_DEFAULTS.minimumSimilarity);
      expect(query.requestId).toBeTruthy();
    });

    it('inherits timeframe from snapshot', () => {
      const snapshot = createPatternObservationFixture();
      const query = createSimilarityQuery(snapshot);
      expect(query.filters.timeframe).toBe(snapshot.identity.timeframe);
    });

    it('applies excludeObservationId when provided', () => {
      const snapshot = createPatternObservationFixture();
      const query = createSimilarityQuery(snapshot, { excludeObservationId: 'obs-999' });
      expect(query.filters.excludeObservationId).toBe('obs-999');
    });
  });
});

// ===========================================================================
// 006I-B: Schema validation
// ===========================================================================

describe('006I-B: SimilaritySchemaService', () => {
  let schema: SimilaritySchemaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [SimilaritySchemaService] }).compile();
    schema = module.get(SimilaritySchemaService);
  });

  it('valid query passes', () => {
    const result = schema.validateQuery(buildValidQuery());
    expect(result.valid).toBe(true);
    expect(result.violations).toHaveLength(0);
  });

  it('query with 54-element vector rejected', () => {
    const snapshot = createPatternObservationFixture({
      featureVector: { version: PATTERN_FEATURE_VECTOR_VERSION, names: PATTERN_FEATURE_NAMES.slice(0, 54) as unknown as string[], values: new Array(54).fill(0.5), availability: new Array(54).fill('AVAILABLE') },
    });
    const result = schema.validateQuery(buildValidQuery({ snapshot }));
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.includes('54'))).toBe(true);
  });

  it('query with NaN in feature values rejected', () => {
    const values = new Array(55).fill(0.5); values[10] = NaN;
    const snapshot = createPatternObservationFixture({
      featureVector: { version: PATTERN_FEATURE_VECTOR_VERSION, names: [...PATTERN_FEATURE_NAMES], values, availability: new Array(55).fill('AVAILABLE') },
    });
    const result = schema.validateQuery(buildValidQuery({ snapshot }));
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.toLowerCase().includes('non-finite') || v.toLowerCase().includes('nan'))).toBe(true);
  });

  it('candidateLimit < 1 rejected', () => {
    const result = schema.validateQuery(buildValidQuery({ candidateLimit: 0 }));
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.includes('candidateLimit'))).toBe(true);
  });

  it('finalLimit > candidateLimit rejected', () => {
    const result = schema.validateQuery(buildValidQuery({ candidateLimit: 10, finalLimit: 20 }));
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.includes('finalLimit'))).toBe(true);
  });

  it('minimumSimilarity > 1 rejected', () => {
    expect(schema.validateQuery(buildValidQuery({ minimumSimilarity: 1.5 })).valid).toBe(false);
  });

  it('minimumSimilarity < 0 rejected', () => {
    expect(schema.validateQuery(buildValidQuery({ minimumSimilarity: -0.1 })).valid).toBe(false);
  });

  it('empty requestId rejected', () => {
    const result = schema.validateQuery(buildValidQuery({ requestId: '' }));
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.includes('requestId'))).toBe(true);
  });

  it('invalid requestedAt rejected', () => {
    expect(schema.validateQuery(buildValidQuery({ requestedAt: 'not-a-date' })).valid).toBe(false);
  });

  it('wrong contractVersion in snapshot rejected', () => {
    const snapshot = createPatternObservationFixture({
      metadata: { snapshotVersion: PATTERN_SNAPSHOT_VERSION, contractVersion: 'WRONG' as any, vectorVersion: PATTERN_FEATURE_VECTOR_VERSION, featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION },
    });
    const result = schema.validateQuery(buildValidQuery({ snapshot }));
    expect(result.valid).toBe(false);
    expect(result.violations.some((v) => v.includes('contractVersion'))).toBe(true);
  });

  describe('sanitizeScore', () => {
    it('valid score in [0,1] unchanged', () => {
      const r = schema.sanitizeScore(0.75, 'test');
      expect(r.value).toBe(0.75); expect(r.clamped).toBe(false); expect(r.warning).toBeNull();
    });
    it('NaN clamped to 0 with warning', () => {
      const r = schema.sanitizeScore(NaN, 'test');
      expect(r.value).toBe(0); expect(r.clamped).toBe(true); expect(r.warning).toContain('NaN');
    });
    it('Infinity clamped to 0', () => {
      const r = schema.sanitizeScore(Infinity, 'test');
      expect(r.value).toBe(0); expect(r.clamped).toBe(true);
    });
    it('negative clamped to 0', () => {
      const r = schema.sanitizeScore(-0.1, 'test');
      expect(r.value).toBe(0); expect(r.clamped).toBe(true);
    });
    it('score > 1 clamped to 1', () => {
      const r = schema.sanitizeScore(1.2, 'test');
      expect(r.value).toBe(1); expect(r.clamped).toBe(true);
    });
  });
});

// ===========================================================================
// 006I-C: Query builder
// ===========================================================================

describe('006I-C: SimilarityQueryBuilder', () => {
  let builder: SimilarityQueryBuilder;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [SimilarityQueryBuilder] }).compile();
    builder = module.get(SimilarityQueryBuilder);
  });

  it('valid snapshot builds successfully', () => {
    const snapshot = createPatternObservationFixture({ identity: { timestamp: '2026-09-01T10:00:00.000Z' } as any });
    const result = builder.build(snapshot, { requestedAt: '2026-10-06T08:00:00.000Z' });
    expect(result.ok).toBe(true);
  });

  it('future snapshot timestamp triggers LEAKAGE_DETECTED', () => {
    const snapshot = createPatternObservationFixture({ identity: { timestamp: '2027-01-01T00:00:00.000Z' } as any });
    const result = builder.build(snapshot, { requestedAt: '2026-10-06T08:00:00.000Z' });
    expect(result.ok).toBe(false);
    if (!result.ok) { expect(result.code).toBe('LEAKAGE_DETECTED'); }
  });

  it('NaN in feature vector triggers QUERY_VECTOR_INVALID', () => {
    const values = new Array(55).fill(0.5); values[5] = NaN;
    const snapshot = createPatternObservationFixture({
      identity: { timestamp: '2026-09-01T10:00:00.000Z' } as any,
      featureVector: { version: PATTERN_FEATURE_VECTOR_VERSION, names: [...PATTERN_FEATURE_NAMES], values, availability: new Array(55).fill('AVAILABLE') },
    });
    const result = builder.build(snapshot, { requestedAt: '2026-10-06T08:00:00.000Z' });
    expect(result.ok).toBe(false);
    if (!result.ok) { expect(result.code).toBe('QUERY_VECTOR_INVALID'); }
  });

  it('timeframe propagated to filters from snapshot', () => {
    const snapshot = createPatternObservationFixture({ identity: { timestamp: '2026-09-01T10:00:00.000Z', timeframe: '1H' } as any });
    const result = builder.build(snapshot, { requestedAt: '2026-10-06T08:00:00.000Z' });
    expect(result.ok).toBe(true);
    if (result.ok) { expect(result.query.filters.timeframe).toBe('1H'); }
  });
});

// ===========================================================================
// 006I-D: Compatibility gate
// ===========================================================================

describe('006I-D: SimilarityCompatibilityService', () => {
  let compat: SimilarityCompatibilityService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [SimilarityCompatibilityService] }).compile();
    compat = module.get(SimilarityCompatibilityService);
  });

  const query = buildValidQuery();

  it('all-matching payload is compatible', () => { expect(compat.isCompatible(buildQdrantResult(), query)).toBe(true); });
  it('wrong contractVersion -> incompatible', () => { expect(compat.isCompatible(buildQdrantResult({ contractVersion: 'OLD-1.0' }), query)).toBe(false); });
  it('wrong snapshotVersion -> incompatible', () => { expect(compat.isCompatible(buildQdrantResult({ snapshotVersion: 'OLD-SNAPSHOT' }), query)).toBe(false); });
  it('wrong vectorVersion -> incompatible', () => { expect(compat.isCompatible(buildQdrantResult({ vectorVersion: 'OLD-VECTOR' }), query)).toBe(false); });
  it('wrong featureVocabularyVersion -> incompatible', () => { expect(compat.isCompatible(buildQdrantResult({ featureVocabularyVersion: 'OLD-VOCAB' }), query)).toBe(false); });
  it('different timeframe -> incompatible', () => { expect(compat.isCompatible(buildQdrantResult({ timeframe: '1D' }), query)).toBe(false); });
  it('qualityValid=false when requireValidQuality=true -> incompatible', () => { expect(compat.isCompatible(buildQdrantResult({ qualityValid: false }), query)).toBe(false); });

  it('excludeObservationId matched -> incompatible', () => {
    const q = buildValidQuery({ filters: { timeframe: '5M', requireValidQuality: true, excludeObservationId: 'obs-001' } });
    expect(compat.isCompatible(buildQdrantResult(), q)).toBe(false);
  });

  it('mixed batch: only compatible records pass', () => {
    const results = [buildQdrantResult(), buildQdrantResult({ contractVersion: 'OLD' }), buildQdrantResult({ observationId: 'obs-002' })];
    const { compatible, totalRetrieved, totalCompatible } = compat.filterCompatible(results, query);
    expect(totalRetrieved).toBe(3);
    expect(totalCompatible).toBe(2);
    expect(compatible).toHaveLength(2);
  });

  it('all incompatible -> empty result (not error)', () => {
    const results = [buildQdrantResult({ contractVersion: 'OLD' }), buildQdrantResult({ timeframe: '1D' })];
    const { compatible } = compat.filterCompatible(results, query);
    expect(compatible).toHaveLength(0);
  });
});

// ===========================================================================
// 006I-F: Vector similarity
// ===========================================================================

describe('006I-F: VectorSimilarityService', () => {
  let svc: VectorSimilarityService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [VectorSimilarityService] }).compile();
    svc = module.get(VectorSimilarityService);
  });

  it('identical vectors -> 1.0', () => {
    const v = new Array(55).fill(0.5);
    expect(svc.compute(v, v).score).toBeCloseTo(1.0, 5);
  });
  it('zero vector A -> 0', () => { expect(svc.compute(new Array(55).fill(0), new Array(55).fill(0.5)).score).toBe(0); });
  it('zero vector B -> 0', () => { expect(svc.compute(new Array(55).fill(0.5), new Array(55).fill(0)).score).toBe(0); });
  it('both zero -> 0', () => { expect(svc.compute(new Array(55).fill(0), new Array(55).fill(0)).score).toBe(0); });

  it('NaN in A -> 0 with warning', () => {
    const a = new Array(55).fill(0.5); a[0] = NaN;
    const { score, warning } = svc.compute(a, new Array(55).fill(0.5));
    expect(score).toBe(0); expect(warning).toBeTruthy();
  });

  it('result always in [0, 1]', () => {
    for (let t = 0; t < 20; t++) {
      const { score } = svc.compute(Array.from({ length: 55 }, () => Math.random()), Array.from({ length: 55 }, () => Math.random()));
      expect(score).toBeGreaterThanOrEqual(0); expect(score).toBeLessThanOrEqual(1);
    }
  });

  it('symmetry: compute(a,b) === compute(b,a)', () => {
    const a = Array.from({ length: 55 }, (_, i) => i / 54);
    const b = Array.from({ length: 55 }, (_, i) => 1 - i / 54);
    expect(svc.compute(a, b).score).toBeCloseTo(svc.compute(b, a).score, 10);
  });
});

// ===========================================================================
// 006I-F: Feature similarity
// ===========================================================================

describe('006I-F: FeatureSimilarityService', () => {
  let svc: FeatureSimilarityService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [FeatureSimilarityService] }).compile();
    svc = module.get(FeatureSimilarityService);
  });

  const N = 55;
  const allAvailable = new Array(N).fill('AVAILABLE') as any[];

  it('all AVAILABLE, identical values -> 1.0', () => {
    const v = new Array(N).fill(0.5);
    expect(svc.compute(v, allAvailable, v, allAvailable)).toBeCloseTo(1.0, 5);
  });
  it('all AVAILABLE, max difference -> 0', () => {
    expect(svc.compute(new Array(N).fill(0), allAvailable, new Array(N).fill(1), allAvailable)).toBeCloseTo(0.0, 5);
  });
  it('current=AVAILABLE, historical=MISSING -> 0', () => {
    const v = new Array(N).fill(0.5);
    const missing = new Array(N).fill('MISSING') as any[];
    expect(svc.compute(v, allAvailable, v, missing)).toBe(0);
  });
  it('current=MISSING -> excluded, returns 0 when all missing', () => {
    const v = new Array(N).fill(0.5);
    const missing = new Array(N).fill('MISSING') as any[];
    expect(svc.compute(v, missing, v, allAvailable)).toBe(0);
  });
  it('result always in [0, 1]', () => {
    for (let t = 0; t < 10; t++) {
      const score = svc.compute(Array.from({ length: N }, () => Math.random()), allAvailable, Array.from({ length: N }, () => Math.random()), allAvailable);
      expect(score).toBeGreaterThanOrEqual(0); expect(score).toBeLessThanOrEqual(1);
    }
  });
});

// ===========================================================================
// 006I-F: Semantic similarity
// ===========================================================================

describe('006I-F: SemanticSimilarityService', () => {
  let svc: SemanticSimilarityService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [SemanticSimilarityService] }).compile();
    svc = module.get(SemanticSimilarityService);
  });

  const fp = (trend: string, momentum: string, volatility: string, volume: string, structure: string, regime: string) => ({
    trend, momentum, volatility, volume, structure, regime,
    key: `TREND=${trend}|MOMENTUM=${momentum}|VOLATILITY=${volatility}|VOLUME=${volume}|STRUCTURE=${structure}|REGIME=${regime}`,
  });

  it('all 6 dimensions match -> 1.0', () => {
    const a = fp('BULLISH','BULLISH','NORMAL','ACCUMULATION','BULLISH','TRENDING_BULLISH');
    expect(svc.compute(a as any, a as any)).toBeCloseTo(1.0, 5);
  });
  it('no dimensions match -> 0.0', () => {
    const a = fp('BULLISH','BULLISH','NORMAL','ACCUMULATION','BULLISH','TRENDING_BULLISH');
    const b = fp('BEARISH','BEARISH','HIGH','DISTRIBUTION','BEARISH','TRENDING_BEARISH');
    expect(svc.compute(a as any, b as any)).toBeCloseTo(0.0, 5);
  });
  it('only trend matches -> 0.25', () => {
    const a = fp('BULLISH','BULLISH','NORMAL','ACCUMULATION','BULLISH','TRENDING_BULLISH');
    const b = fp('BULLISH','BEARISH','HIGH','DISTRIBUTION','BEARISH','TRENDING_BEARISH');
    expect(svc.compute(a as any, b as any)).toBeCloseTo(0.25, 5);
  });
  it('result always in [0, 1]', () => {
    const a = fp('BULLISH','BULLISH','NORMAL','ACCUMULATION','BULLISH','TRENDING_BULLISH');
    const b = fp('NEUTRAL','NEUTRAL','LOW','NEUTRAL','RANGE','RANGE');
    const score = svc.compute(a as any, b as any);
    expect(score).toBeGreaterThanOrEqual(0); expect(score).toBeLessThanOrEqual(1);
  });
  it('exactKeyMatch true for identical fingerprints', () => {
    const a = fp('BULLISH','BULLISH','NORMAL','ACCUMULATION','BULLISH','TRENDING_BULLISH');
    expect(svc.exactKeyMatch(a as any, a as any)).toBe(true);
  });
  it('exactKeyMatch false for different fingerprints', () => {
    const a = fp('BULLISH','BULLISH','NORMAL','ACCUMULATION','BULLISH','TRENDING_BULLISH');
    const b = fp('BEARISH','BEARISH','HIGH','DISTRIBUTION','BEARISH','TRENDING_BEARISH');
    expect(svc.exactKeyMatch(a as any, b as any)).toBe(false);
  });
});

// ===========================================================================
// 006I-G: Ranking
// ===========================================================================

describe('006I-G: SimilarityRankingService', () => {
  let ranking: SimilarityRankingService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [SimilarityRankingService] }).compile();
    ranking = module.get(SimilarityRankingService);
  });

  function makeCandidate(observationId: string, finalSimilarity: number, qualityScore = 0.9, timestamp = '2026-09-01T10:00:00.000Z'): ScoredCandidate {
    const record = buildRecord({
      observationId,
      observation: createPatternObservationFixture({
        identity: { timestamp } as any,
        quality: { score: qualityScore, valid: true, issueCount: 0, featureCoverage: 1, missingFeatureCount: 0, invalidFeatureCount: 0, staleData: false, timeframeCoverage: 1 },
      }),
    });
    return { record, breakdown: { vectorSimilarity: finalSimilarity, featureSimilarity: finalSimilarity, semanticSimilarity: finalSimilarity, qualityAdjustment: qualityScore, availabilityPenalty: 1.0, finalSimilarity } };
  }

  it('higher finalSimilarity ranked first', () => {
    const matches = ranking.rank([makeCandidate('obs-low', 0.72), makeCandidate('obs-high', 0.95)], 0.70, 10);
    expect(matches[0].observationId).toBe('obs-high');
    expect(matches[0].rank).toBe(1);
  });

  it('equal similarity -> higher quality ranked first', () => {
    const matches = ranking.rank([makeCandidate('obs-low-q', 0.90, 0.70), makeCandidate('obs-high-q', 0.90, 0.95)], 0.70, 10);
    expect(matches[0].observationId).toBe('obs-high-q');
  });

  it('equal similarity and quality -> more recent timestamp first', () => {
    const matches = ranking.rank([
      makeCandidate('obs-old', 0.90, 0.90, '2026-01-01T00:00:00.000Z'),
      makeCandidate('obs-recent', 0.90, 0.90, '2026-09-01T00:00:00.000Z'),
    ], 0.70, 10);
    expect(matches[0].observationId).toBe('obs-recent');
  });

  it('equal all three -> lexicographically lower observationId first (deterministic)', () => {
    const ts = '2026-09-01T00:00:00.000Z';
    const matches = ranking.rank([makeCandidate('obs-zzz', 0.90, 0.90, ts), makeCandidate('obs-aaa', 0.90, 0.90, ts)], 0.70, 10);
    expect(matches[0].observationId).toBe('obs-aaa');
  });

  it('results deduplicated by observationId (best kept)', () => {
    const matches = ranking.rank([makeCandidate('obs-001', 0.95), makeCandidate('obs-001', 0.80)], 0.70, 10);
    expect(matches).toHaveLength(1);
    expect(matches[0].score.finalSimilarity).toBe(0.95);
  });

  it('results limited to finalLimit', () => {
    const candidates = Array.from({ length: 20 }, (_, i) => makeCandidate(`obs-${i.toString().padStart(3,'0')}`, 0.9 - i * 0.01));
    const matches = ranking.rank(candidates, 0.70, 5);
    expect(matches).toHaveLength(5);
  });

  it('records below minimumSimilarity excluded', () => {
    const matches = ranking.rank([makeCandidate('obs-pass', 0.80), makeCandidate('obs-fail', 0.60)], 0.70, 10);
    expect(matches).toHaveLength(1);
    expect(matches[0].observationId).toBe('obs-pass');
  });

  it('ranking is deterministic: same input -> same output', () => {
    const candidates = [makeCandidate('obs-b', 0.88), makeCandidate('obs-a', 0.92), makeCandidate('obs-c', 0.85)];
    const first  = ranking.rank(candidates, 0.70, 10).map((m) => m.observationId);
    const second = ranking.rank(candidates, 0.70, 10).map((m) => m.observationId);
    expect(first).toEqual(second);
  });

  it('ranks are 1-indexed and sequential', () => {
    const candidates = [makeCandidate('obs-x', 0.95), makeCandidate('obs-y', 0.85), makeCandidate('obs-z', 0.75)];
    const matches = ranking.rank(candidates, 0.70, 10);
    expect(matches.map((m) => m.rank)).toEqual([1, 2, 3]);
  });
});

// ===========================================================================
// 006I-H: Outcome aggregation
// ===========================================================================

describe('006I-H: HistoricalOutcomeAggregatorService', () => {
  let svc: HistoricalOutcomeAggregatorService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [HistoricalOutcomeAggregatorService] }).compile();
    svc = module.get(HistoricalOutcomeAggregatorService);
  });

  function makeMatch(trend: string): HistoricalSimilarityMatch {
    const obs = createPatternObservationFixture({ marketState: { trend: trend as any, momentum: 'BULLISH', volatility: 'NORMAL', volume: 'ACCUMULATION', structure: 'BULLISH', regime: 'TRENDING_BULLISH' } });
    return { observationId: `obs-${trend}-${Math.random()}`, observationKey: 'key', identityHash: 'hash', rank: 1, score: { vectorSimilarity: 0.9, featureSimilarity: 0.9, semanticSimilarity: 1.0, qualityAdjustment: 0.95, availabilityPenalty: 1.0, finalSimilarity: 0.9 }, observation: obs, storedAt: '2026-09-01T10:05:00.000Z', observedAt: '2026-09-01T10:00:00.000Z' };
  }

  it('empty matches -> sampleSize=0, all rates=0', () => {
    const dist = svc.aggregate([]);
    expect(dist.sampleSize).toBe(0); expect(dist.positiveRate).toBe(0); expect(dist.negativeRate).toBe(0);
  });
  it('all BULLISH -> positiveRate=1.0', () => {
    const dist = svc.aggregate([makeMatch('BULLISH'), makeMatch('BULLISH'), makeMatch('BULLISH')]);
    expect(dist.positiveRate).toBe(1.0); expect(dist.negativeRate).toBe(0);
  });
  it('all BEARISH -> negativeRate=1.0', () => {
    expect(svc.aggregate([makeMatch('BEARISH'), makeMatch('BEARISH')]).negativeRate).toBe(1.0);
  });
  it('mixed rates sum to 1.0', () => {
    const dist = svc.aggregate([makeMatch('BULLISH'), makeMatch('BULLISH'), makeMatch('BEARISH'), makeMatch('NEUTRAL')]);
    expect(dist.positiveRate + dist.negativeRate + dist.neutralRate).toBeCloseTo(1.0, 10);
  });
  it('return statistics all null in v1.0', () => {
    const dist = svc.aggregate([makeMatch('BULLISH')]);
    expect(dist.meanReturn).toBeNull(); expect(dist.medianReturn).toBeNull();
    expect(dist.meanMfe).toBeNull(); expect(dist.bestReturn).toBeNull();
  });
});

// ===========================================================================
// 006I-I: Safety service
// ===========================================================================

describe('006I-I: SimilaritySafetyService', () => {
  let safety: SimilaritySafetyService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [SimilaritySafetyService] }).compile();
    safety = module.get(SimilaritySafetyService);
  });

  const REQUESTED_AT = '2026-10-06T08:00:00.000Z';

  it('historical record in the past passes', () => {
    const record = buildRecord({ observation: createPatternObservationFixture({ identity: { timestamp: '2026-09-01T10:00:00.000Z' } as any }) });
    expect(safety.checkRecord(record, REQUESTED_AT).passed).toBe(true);
  });

  it('historical record with future timestamp fails leakage', () => {
    const record = buildRecord({ observation: createPatternObservationFixture({ identity: { timestamp: '2027-01-01T00:00:00.000Z' } as any }) });
    const result = safety.checkRecord(record, REQUESTED_AT);
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.toLowerCase().includes('leakage'))).toBe(true);
  });

  it('matching excludeObservationId fails', () => {
    const record = buildRecord({ observationId: 'obs-current' });
    expect(safety.checkRecord(record, REQUESTED_AT, 'obs-current').passed).toBe(false);
  });

  describe('sanitizeScore', () => {
    it('NaN -> 0 with warning', () => { const r = safety.sanitizeScore(NaN, 'ctx'); expect(r.value).toBe(0); expect(r.warning).toContain('NaN'); });
    it('Infinity -> 0 with warning', () => { const r = safety.sanitizeScore(Infinity, 'ctx'); expect(r.value).toBe(0); expect(r.clamped).toBe(true); });
    it('valid 0.5 unchanged', () => { const r = safety.sanitizeScore(0.5, 'ctx'); expect(r.value).toBe(0.5); expect(r.clamped).toBe(false); });
    it('score > 1 clamped to 1', () => { const r = safety.sanitizeScore(1.5, 'ctx'); expect(r.value).toBe(1); });
  });
});

// ===========================================================================
// 006I-J: Evidence service
// ===========================================================================

describe('006I-J: HistoricalSimilarityEvidenceService', () => {
  let svc: HistoricalSimilarityEvidenceService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({ providers: [HistoricalSimilarityEvidenceService] }).compile();
    svc = module.get(HistoricalSimilarityEvidenceService);
  });

  function baseInput(matchCount: number, topSim: number) {
    const matches = Array.from({ length: matchCount }, (_, i) => ({
      observationId: `obs-${i}`, observationKey: 'key', identityHash: 'hash', rank: i + 1,
      score: { vectorSimilarity: topSim, featureSimilarity: topSim, semanticSimilarity: 1.0, qualityAdjustment: 0.9, availabilityPenalty: 1.0, finalSimilarity: topSim },
      observation: createPatternObservationFixture({ marketState: { trend: 'BULLISH', momentum: 'BULLISH', volatility: 'NORMAL', volume: 'ACCUMULATION', structure: 'BULLISH', regime: 'TRENDING_BULLISH' } }),
      storedAt: '2026-09-01T10:05:00.000Z', observedAt: '2026-09-01T10:00:00.000Z',
    } as HistoricalSimilarityMatch));

    return {
      matches,
      outcomeDistribution: { sampleSize: matchCount, positiveCount: matchCount, negativeCount: 0, neutralCount: 0, unresolvedCount: 0, unknownCount: 0, positiveRate: matchCount > 0 ? 1.0 : 0, negativeRate: 0, neutralRate: 0, meanReturn: null, medianReturn: null, meanMfe: null, medianMfe: null, meanMae: null, medianMae: null, bestReturn: null, worstReturn: null },
      requestId: 'req-001', queriedAt: '2026-10-06T08:00:00.000Z', timeframe: '5M',
      candidatesRetrieved: 50, candidatesCompatible: matchCount, searchLatencyMs: 10, rankingLatencyMs: 5, totalLatencyMs: 20,
    };
  }

  it('10+ high-similarity matches -> STRONG', () => { expect(svc.build(baseInput(10, 0.90)).evidenceQuality).toBe('STRONG'); });
  it('5-9 matches >= 0.75 -> MODERATE', () => { expect(svc.build(baseInput(5, 0.80)).evidenceQuality).toBe('MODERATE'); });
  it('1-4 matches -> WEAK', () => { expect(svc.build(baseInput(3, 0.75)).evidenceQuality).toBe('WEAK'); });
  it('0 matches -> INSUFFICIENT', () => { expect(svc.build(baseInput(0, 0)).evidenceQuality).toBe('INSUFFICIENT'); });

  it('positiveRate > 0.60 -> direction BULLISH', () => { expect(svc.build(baseInput(10, 0.90)).direction).toBe('BULLISH'); });
  it('category is HISTORICAL', () => { expect(svc.build(baseInput(10, 0.90)).category).toBe('HISTORICAL'); });
  it('source is ASTRA_006I_HISTORICAL_SIMILARITY', () => { expect(svc.build(baseInput(5, 0.80)).source).toBe('ASTRA_006I_HISTORICAL_SIMILARITY'); });

  it('strength decays with low sampleSize', () => {
    expect(svc.build(baseInput(90, 0.95)).strength).toBeGreaterThan(svc.build(baseInput(1, 0.95)).strength);
  });
  it('confidence decays with low sampleSize', () => {
    expect(svc.build(baseInput(20, 0.90)).confidence).toBeGreaterThan(svc.build(baseInput(1, 0.90)).confidence);
  });

  it('all numeric fields in [0, 1]', () => {
    const ev = svc.build(baseInput(10, 0.90));
    for (const field of [ev.strength, ev.confidence, ev.reliability, ev.dataQuality]) {
      expect(field).toBeGreaterThanOrEqual(0); expect(field).toBeLessThanOrEqual(1);
    }
  });

  it('provenance is JSON with correct fields', () => {
    const ev = svc.build(baseInput(5, 0.85));
    const prov = JSON.parse(ev.provenance);
    expect(prov.source).toBe('HISTORICAL_PATTERN_MEMORY');
    expect(prov.similarityContractVersion).toBe(SIMILARITY_CONTRACT_VERSION);
    expect(prov.matchedObservationIds).toHaveLength(5);
  });
});

// ===========================================================================
// 006I-N: Integration pipeline
// ===========================================================================

describe('006I-N: HistoricalPatternSimilarityService (Integration)', () => {
  let service: HistoricalPatternSimilarityService;
  let mockQdrant: jest.Mocked<QdrantService>;
  let mockRepo: jest.Mocked<PatternMemoryRepository>;

  beforeEach(async () => {
    mockQdrant = { searchPoints: jest.fn() } as any;
    mockRepo   = { findByObservationId: jest.fn() } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SimilaritySchemaService, SimilarityQueryBuilder, SimilarityCompatibilityService,
        { provide: HistoricalCandidateRetrieverService, useFactory: (qdrant: QdrantService, repo: PatternMemoryRepository, compat: SimilarityCompatibilityService) => new HistoricalCandidateRetrieverService(qdrant, repo, compat), inject: [QdrantService, PatternMemoryRepository, SimilarityCompatibilityService] },
        VectorSimilarityService, FeatureSimilarityService, SemanticSimilarityService,
        SimilarityRankingService, HistoricalOutcomeAggregatorService,
        HistoricalSimilarityEvidenceService, SimilaritySafetyService,
        HistoricalPatternSimilarityService,
        { provide: QdrantService, useValue: mockQdrant },
        { provide: PatternMemoryRepository, useValue: mockRepo },
      ],
    }).compile();

    service = module.get(HistoricalPatternSimilarityService);
  });

  function makeQuery(overrides: Partial<HistoricalSimilarityQuery> = {}): HistoricalSimilarityQuery {
    const snapshot = createPatternObservationFixture({ identity: { timestamp: '2026-09-01T10:00:00.000Z' } as any });
    return { snapshot, candidateLimit: 50, finalLimit: 10, minimumSimilarity: 0.70, requestId: 'req-int-001', requestedAt: '2026-10-06T08:00:00.000Z', filters: { timeframe: '5M', requireValidQuality: true }, ...overrides };
  }

  function makeHistoricalRecord(observationId = 'obs-hist'): HistoricalPatternMemoryRecord {
    return buildRecord({
      observationId,
      observation: createPatternObservationFixture({ identity: { timestamp: '2026-08-01T10:00:00.000Z', timeframe: '5M' } as any }),
    });
  }

  function makeQdrantPoint(observationId = 'obs-hist') {
    return { id: observationId, score: 0.92, payload: buildPayload({ observationId }) as any };
  }

  it('SUCCESS: full pipeline with one matching record', async () => {
    mockQdrant.searchPoints.mockResolvedValue([makeQdrantPoint()]);
    mockRepo.findByObservationId.mockResolvedValue(makeHistoricalRecord());
    const result = await service.findSimilar(makeQuery());
    expect(result.success).toBe(true);
    expect(result.status).toBe('SUCCESS');
    expect(result.evidence).not.toBeNull();
    expect(result.evidence!.category).toBe('HISTORICAL');
    expect(result.evidence!.matchCount).toBe(1);
  });

  it('NO_HISTORY: healthy system, no matching records', async () => {
    mockQdrant.searchPoints.mockResolvedValue([]);
    const result = await service.findSimilar(makeQuery());
    expect(result.success).toBe(false);
    expect(result.status).toBe('NO_HISTORY');
    expect(result.evidence).toBeNull();
  });

  it('UNAVAILABLE: Qdrant throws -> status=UNAVAILABLE, evidence=null', async () => {
    mockQdrant.searchPoints.mockRejectedValue(new Error('Connection refused'));
    const result = await service.findSimilar(makeQuery());
    expect(result.success).toBe(false);
    expect(result.status).toBe('UNAVAILABLE');
    expect(result.evidence).toBeNull();
    expect(result.failures.length).toBeGreaterThan(0);
  });

  it('REJECTED: invalid snapshot contractVersion -> status=REJECTED', async () => {
    const badSnapshot = createPatternObservationFixture({ metadata: { snapshotVersion: PATTERN_SNAPSHOT_VERSION, contractVersion: 'WRONG' as any, vectorVersion: PATTERN_FEATURE_VECTOR_VERSION, featureVocabularyVersion: PATTERN_FEATURE_REGISTRY_VERSION } });
    const result = await service.findSimilar(makeQuery({ snapshot: badSnapshot }));
    expect(result.success).toBe(false);
    expect(result.status).toBe('REJECTED');
    expect(result.evidence).toBeNull();
  });

  it('REJECTED: future snapshot timestamp -> status=REJECTED', async () => {
    const futureSnapshot = createPatternObservationFixture({ identity: { timestamp: '2099-01-01T00:00:00.000Z' } as any });
    const result = await service.findSimilar(makeQuery({ snapshot: futureSnapshot }));
    expect(result.success).toBe(false);
    expect(result.status).toBe('REJECTED');
    expect(result.evidence).toBeNull();
  });

  it('self-exclusion: current observation excluded from its own search', async () => {
    const record = makeHistoricalRecord('obs-self');
    mockQdrant.searchPoints.mockResolvedValue([makeQdrantPoint('obs-self')]);
    mockRepo.findByObservationId.mockResolvedValue(record);
    const query = makeQuery({ filters: { timeframe: '5M', requireValidQuality: true, excludeObservationId: 'obs-self' } });
    const result = await service.findSimilar(query);
    expect(result.status).toBe('NO_HISTORY');
  });

  it('UNAVAILABLE != NO_HISTORY (distinct status codes)', async () => {
    mockQdrant.searchPoints.mockRejectedValue(new Error('network error'));
    const r1 = await service.findSimilar(makeQuery());
    mockQdrant.searchPoints.mockResolvedValue([]);
    const r2 = await service.findSimilar(makeQuery());
    expect(r1.status).toBe('UNAVAILABLE');
    expect(r2.status).toBe('NO_HISTORY');
    expect(r1.status).not.toBe(r2.status);
  });

  it('determinism: same input produces identical similarity scores', async () => {
    mockQdrant.searchPoints.mockResolvedValue([makeQdrantPoint()]);
    mockRepo.findByObservationId.mockResolvedValue(makeHistoricalRecord());
    const q = makeQuery({ requestId: 'fixed-id' });
    const r1 = await service.findSimilar(q);
    const r2 = await service.findSimilar(q);
    expect(r1.status).toBe(r2.status);
    expect(r1.evidence?.topSimilarity).toBe(r2.evidence?.topSimilarity);
    expect(r1.evidence?.matches[0]?.score.finalSimilarity).toBe(r2.evidence?.matches[0]?.score.finalSimilarity);
  });

  it('latency fields all populated and >= 0', async () => {
    mockQdrant.searchPoints.mockResolvedValue([makeQdrantPoint()]);
    mockRepo.findByObservationId.mockResolvedValue(makeHistoricalRecord());
    const result = await service.findSimilar(makeQuery());
    expect(result.latency.totalMs).toBeGreaterThanOrEqual(0);
    expect(result.latency.qdrantSearchMs).toBeGreaterThanOrEqual(0);
    expect(result.latency.rankingMs).toBeGreaterThanOrEqual(0);
    expect(result.latency.evidenceBuildMs).toBeGreaterThanOrEqual(0);
  });

  it('success result provenance has correct fields', async () => {
    mockQdrant.searchPoints.mockResolvedValue([makeQdrantPoint()]);
    mockRepo.findByObservationId.mockResolvedValue(makeHistoricalRecord());
    const result = await service.findSimilar(makeQuery());
    const prov = JSON.parse(result.evidence!.provenance);
    expect(prov.source).toBe('HISTORICAL_PATTERN_MEMORY');
    expect(prov.similarityContractVersion).toBe(SIMILARITY_CONTRACT_VERSION);
    expect(prov.memoryContractVersion).toBe(SIMILARITY_REQUIRED_MEMORY_CONTRACT_VERSION);
  });

  it('UNAVAILABLE failure result has populated failures array', async () => {
    mockQdrant.searchPoints.mockRejectedValue(new Error('down'));
    const result = await service.findSimilar(makeQuery());
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0].code).toMatch(/QDRANT/);
    expect(result.failures[0].recoverable).toBe(true);
  });

  it('evidence conforms to EvidenceSignal shape (006E compatible)', async () => {
    mockQdrant.searchPoints.mockResolvedValue([makeQdrantPoint()]);
    mockRepo.findByObservationId.mockResolvedValue(makeHistoricalRecord());
    const result = await service.findSimilar(makeQuery());
    const ev = result.evidence!;
    expect(ev.id).toBeTruthy();
    expect(ev.source).toBe('ASTRA_006I_HISTORICAL_SIMILARITY');
    expect(ev.category).toBe('HISTORICAL');
    expect(['BULLISH','BEARISH','NEUTRAL','UNKNOWN']).toContain(ev.direction);
    expect(ev.strength).toBeGreaterThanOrEqual(0);
    expect(ev.confidence).toBeGreaterThanOrEqual(0);
    expect(ev.reliability).toBeGreaterThanOrEqual(0);
    expect(ev.dataQuality).toBeGreaterThanOrEqual(0);
    expect(ev.timestamp).toBeTruthy();
    expect(ev.timeframe).toBe('5M');
    expect(ev.provenance).toBeTruthy();
  });
});
