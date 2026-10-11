/**
 * ASTRA 006J -- Scenario Integration Full Test Suite
 *
 * Covers all 006J stages: A (contract), B (schema), C (compatibility),
 * D (safety), E (adapters), F (evidence merge), K (orchestrator/integration).
 */

import { Test, TestingModule } from '@nestjs/testing';

import {
  INTEGRATION_CONTRACT_VERSION,
  INTEGRATION_SCHEMA_VERSION,
  INTEGRATION_RESULT_VERSION,
  INTEGRATION_STATUSES,
  INTEGRATION_FAILURE_CODES,
  INTEGRATION_REQUIRED_DECISION_VERSION,
  INTEGRATION_REQUIRED_SIMILARITY_VERSION,
  ScenarioIntegrationRequest,
  ScenarioIntegrationResult,
} from './scenario-integration.types';

import { ScenarioIntegrationSchemaService } from './scenario-integration.schema';
import { IntegrationCompatibilityService }  from './compatibility/integration-compatibility.service';
import { IntegrationSafetyService }         from './safety/integration-safety.service';
import { HistoricalEvidenceAdapter }        from './adapters/historical-evidence.adapter';
import { HistoricalMatchAdapter }           from './adapters/historical-match.adapter';
import { EvidenceIntegrationService }       from './integration/evidence-integration.service';
import { ScenarioIntegrationService }       from './scenario-integration.service';
import { DecisionPipeline }                 from '../decision/decision-pipeline';

import {
  SIMILARITY_CONTRACT_VERSION,
  HistoricalSimilarityResult,
  HistoricalSimilarityEvidence,
  HistoricalSimilarityMatch,
} from '../similarity/similarity.types';

import { DECISION_MODEL_CONTRACT_VERSION } from '../decision/decision-model.types';
import { RawEvidenceInput } from '../decision/evidence-normalization.types';

import { createPatternObservationFixture } from '../memory/pattern-memory.fixture';
import {
  PATTERN_FEATURE_NAMES,
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../features/pattern-feature.registry';
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PATTERN_SNAPSHOT_VERSION,
} from '../features/pattern-feature.types';
import { PATTERN_MEMORY_VECTOR_VERSION } from '../memory/pattern-memory.types';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

const NOW = '2026-10-06T08:00:00.000Z';
const HISTORICAL = '2026-09-01T10:00:00.000Z';
const FUTURE = '2027-01-01T00:00:00.000Z';

function makeRawEvidence(overrides: Partial<RawEvidenceInput> = {}): RawEvidenceInput {
  return Object.freeze({
    id: 'ev-tech-001', source: 'TECHNICAL', category: 'TECHNICAL', direction: 'BULLISH',
    strength: 0.75, confidence: 0.80, reliability: 0.85, dataQuality: 0.90,
    timestamp: HISTORICAL, timeframe: '5M', provenance: JSON.stringify({ source: 'technical' }),
    ...overrides,
  });
}

function makeHistoricalEvidence(overrides: Partial<HistoricalSimilarityEvidence> = {}): HistoricalSimilarityEvidence {
  const obs = createPatternObservationFixture({
    identity: { symbol: 'RELIANCE', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR', timeframe: '5M', timestamp: HISTORICAL, source: 'fixture.market' } as any,
    marketState: { trend: 'BULLISH', momentum: 'BULLISH', volatility: 'NORMAL', volume: 'ACCUMULATION', structure: 'BULLISH', regime: 'TRENDING_BULLISH' },
  });
  return Object.freeze({
    id: 'hist-ev-001',
    source: 'ASTRA_006I_HISTORICAL_SIMILARITY',
    category: 'HISTORICAL',
    direction: 'BULLISH',
    strength: 0.82,
    confidence: 0.78,
    reliability: 0.80,
    dataQuality: 0.91,
    timestamp: HISTORICAL,
    timeframe: '5M',
    provenance: JSON.stringify({
      source: 'HISTORICAL_PATTERN_MEMORY',
      memoryContractVersion: '006C-1.0',
      similarityContractVersion: '006I-1.0',
      vectorVersion: '006C-VECTOR-1',
      requestId: 'req-001',
      queriedAt: NOW,
      candidatesRetrieved: 50,
      candidatesCompatible: 10,
      matchesFound: 3,
      matchedObservationIds: ['obs-001','obs-002','obs-003'],
      searchLatencyMs: 12,
      rankingLatencyMs: 3,
      totalLatencyMs: 15,
    }),
    matches: Object.freeze([
      Object.freeze({
        observationId: 'obs-001', observationKey: 'key-001', identityHash: 'hash-001', rank: 1,
        score: { vectorSimilarity: 0.92, featureSimilarity: 0.88, semanticSimilarity: 1.0, qualityAdjustment: 0.95, availabilityPenalty: 1.0, finalSimilarity: 0.92 },
        observation: obs,
        storedAt: '2026-09-01T10:05:00.000Z',
        observedAt: HISTORICAL,
      }),
    ]),
    outcomeDistribution: { sampleSize: 3, positiveCount: 3, negativeCount: 0, neutralCount: 0, unresolvedCount: 0, unknownCount: 0, positiveRate: 1.0, negativeRate: 0, neutralRate: 0, meanReturn: null, medianReturn: null, meanMfe: null, medianMfe: null, meanMae: null, medianMae: null, bestReturn: null, worstReturn: null },
    evidenceQuality: 'WEAK',
    matchCount: 3,
    topSimilarity: 0.92,
    meanSimilarity: 0.88,
    ...overrides,
  } as HistoricalSimilarityEvidence);
}

function makeSimilarityResult(overrides: Partial<HistoricalSimilarityResult> = {}): HistoricalSimilarityResult {
  return Object.freeze({
    success: true, status: 'SUCCESS', similarityId: 'sim-001', requestId: 'req-001',
    evidence: makeHistoricalEvidence(),
    failures: Object.freeze([]),
    latency: { queryPreparationMs: 2, compatibilityMs: 1, qdrantSearchMs: 12, rankingMs: 3, outcomeAggregationMs: 1, evidenceBuildMs: 2, totalMs: 21 },
    timestamp: NOW,
    ...overrides,
  });
}

function makeRequest(overrides: Partial<ScenarioIntegrationRequest> = {}): ScenarioIntegrationRequest {
  return Object.freeze({
    similarityResult: makeSimilarityResult(),
    existingEvidence: Object.freeze([makeRawEvidence()]),
    currentRegime: 'TRENDING_BULLISH',
    currentTimeframe: '5M',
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
    provenance: { observationId: 'obs-current', patternSnapshotVersion: '006B-SNAPSHOT-1', featureVectorVersion: '006A-VECTOR-1', historicalMemoryVersion: '006C-1.0', sourceSystems: Object.freeze(['ASTRA_006H', 'ASTRA_006I']) },
    requestId: 'int-req-001',
    requestedAt: NOW,
    ...overrides,
  });
}

// ===========================================================================
// 006J-A: Contract constants
// ===========================================================================

describe('006J-A: Contract Constants', () => {
  it('INTEGRATION_CONTRACT_VERSION is 006J-1.0', () => { expect(INTEGRATION_CONTRACT_VERSION).toBe('006J-1.0'); });
  it('INTEGRATION_SCHEMA_VERSION is 006J-SCHEMA-1', () => { expect(INTEGRATION_SCHEMA_VERSION).toBe('006J-SCHEMA-1'); });
  it('INTEGRATION_RESULT_VERSION is 006J-RESULT-1', () => { expect(INTEGRATION_RESULT_VERSION).toBe('006J-RESULT-1'); });
  it('INTEGRATION_REQUIRED_DECISION_VERSION matches 006E-1.0', () => { expect(INTEGRATION_REQUIRED_DECISION_VERSION).toBe(DECISION_MODEL_CONTRACT_VERSION); });
  it('INTEGRATION_REQUIRED_SIMILARITY_VERSION matches 006I-1.0', () => { expect(INTEGRATION_REQUIRED_SIMILARITY_VERSION).toBe(SIMILARITY_CONTRACT_VERSION); });
  it('INTEGRATION_STATUSES covers all required values', () => {
    for (const s of ['SUCCESS','DEGRADED','REJECTED','PIPELINE_FAILED']) { expect(INTEGRATION_STATUSES).toContain(s); }
  });
  it('INTEGRATION_FAILURE_CODES covers all required codes', () => {
    const required = ['SNAPSHOT_INVALID','REQUEST_INVALID','SIMILARITY_VERSION_INCOMPATIBLE','TIMEFRAME_MISMATCH','LEAKAGE_DETECTED','SELF_MATCH_DETECTED','FUTURE_EVIDENCE_DETECTED','SIMILARITY_UNAVAILABLE','SIMILARITY_REJECTED','HISTORICAL_EVIDENCE_INVALID','EVIDENCE_ADAPTER_FAILED','MATCH_ADAPTER_FAILED','PIPELINE_INTEGRITY_FAILED','PIPELINE_EXECUTION_FAILED'];
    for (const code of required) { expect(INTEGRATION_FAILURE_CODES).toContain(code); }
  });
});

// ===========================================================================
// 006J-B: Input schema validation
// ===========================================================================

describe('006J-B: ScenarioIntegrationSchemaService', () => {
  let schema: ScenarioIntegrationSchemaService;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ providers: [ScenarioIntegrationSchemaService] }).compile();
    schema = mod.get(ScenarioIntegrationSchemaService);
  });

  it('valid request passes', () => { expect(schema.validateRequest(makeRequest()).valid).toBe(true); });
  it('empty requestId rejected', () => { expect(schema.validateRequest(makeRequest({ requestId: '' })).valid).toBe(false); });
  it('invalid requestedAt rejected', () => { expect(schema.validateRequest(makeRequest({ requestedAt: 'not-a-date' })).valid).toBe(false); });
  it('empty currentTimeframe rejected', () => { expect(schema.validateRequest(makeRequest({ currentTimeframe: '' })).valid).toBe(false); });
  it('empty currentRegime rejected', () => { expect(schema.validateRequest(makeRequest({ currentRegime: '' })).valid).toBe(false); });
  it('null existingEvidence rejected', () => { expect(schema.validateRequest(makeRequest({ existingEvidence: null as any })).valid).toBe(false); });
  it('missing keyLevels rejected', () => { expect(schema.validateRequest(makeRequest({ keyLevels: null as any })).valid).toBe(false); });
  it('missing riskContext rejected', () => { expect(schema.validateRequest(makeRequest({ riskContext: null as any })).valid).toBe(false); });
  it('null similarityResult is valid (no-history path)', () => { expect(schema.validateRequest(makeRequest({ similarityResult: null })).valid).toBe(true); });
  it('empty existingEvidence is valid (history-only path)', () => { expect(schema.validateRequest(makeRequest({ existingEvidence: [] })).valid).toBe(true); });
  it('violations array is always populated on failure', () => {
    const result = schema.validateRequest(makeRequest({ requestId: '' }));
    expect(result.valid).toBe(false);
    expect(result.violations.length).toBeGreaterThan(0);
  });
});

// ===========================================================================
// 006J-C: Compatibility gate
// ===========================================================================

describe('006J-C: IntegrationCompatibilityService', () => {
  let compat: IntegrationCompatibilityService;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ providers: [IntegrationCompatibilityService] }).compile();
    compat = mod.get(IntegrationCompatibilityService);
  });

  it('valid result with matching timeframe passes', () => {
    expect(compat.check(makeSimilarityResult(), '5M').compatible).toBe(true);
  });
  it('timeframe mismatch is incompatible', () => {
    expect(compat.check(makeSimilarityResult(), '1D').compatible).toBe(false);
  });
  it('wrong source in evidence is incompatible', () => {
    const r = makeSimilarityResult({ evidence: makeHistoricalEvidence({ source: 'UNKNOWN' as any }) });
    expect(compat.check(r, '5M').compatible).toBe(false);
  });
  it('wrong category in evidence is incompatible', () => {
    const r = makeSimilarityResult({ evidence: makeHistoricalEvidence({ category: 'TECHNICAL' as any }) });
    expect(compat.check(r, '5M').compatible).toBe(false);
  });
  it('NaN strength in evidence is incompatible', () => {
    const r = makeSimilarityResult({ evidence: makeHistoricalEvidence({ strength: NaN }) });
    expect(compat.check(r, '5M').compatible).toBe(false);
  });
  it('strength > 1 is incompatible', () => {
    const r = makeSimilarityResult({ evidence: makeHistoricalEvidence({ strength: 1.5 }) });
    expect(compat.check(r, '5M').compatible).toBe(false);
  });
  it('invalid direction is incompatible', () => {
    const r = makeSimilarityResult({ evidence: makeHistoricalEvidence({ direction: 'INVALID' as any }) });
    expect(compat.check(r, '5M').compatible).toBe(false);
  });
  it('failures array contains specific code on mismatch', () => {
    const result = compat.check(makeSimilarityResult(), '1D');
    expect(result.failures.some((f) => f.code === 'TIMEFRAME_MISMATCH')).toBe(true);
  });

  describe('isEligibleStatus', () => {
    it('SUCCESS is eligible', () => { expect(compat.isEligibleStatus('SUCCESS')).toBe(true); });
    it('PARTIAL is eligible', () => { expect(compat.isEligibleStatus('PARTIAL')).toBe(true); });
    it('UNAVAILABLE is not eligible', () => { expect(compat.isEligibleStatus('UNAVAILABLE')).toBe(false); });
    it('NO_HISTORY is not eligible', () => { expect(compat.isEligibleStatus('NO_HISTORY')).toBe(false); });
    it('REJECTED is not eligible', () => { expect(compat.isEligibleStatus('REJECTED')).toBe(false); });
  });
});

// ===========================================================================
// 006J-D: Safety service
// ===========================================================================

describe('006J-D: IntegrationSafetyService', () => {
  let safety: IntegrationSafetyService;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ providers: [IntegrationSafetyService] }).compile();
    safety = mod.get(IntegrationSafetyService);
  });

  it('evidence with past timestamp passes', () => {
    expect(safety.check(makeHistoricalEvidence({ timestamp: HISTORICAL }), NOW).safe).toBe(true);
  });
  it('evidence with future timestamp is still safe (recoverable failures only)', () => {
    const r = safety.check(makeHistoricalEvidence({ timestamp: FUTURE }), NOW);
    expect(r.failures.every((f) => f.recoverable)).toBe(true);
  });
  it('self-match observationId is excluded from safeMatches', () => {
    const evidence = makeHistoricalEvidence();
    const r = safety.check(evidence, NOW, 'obs-001');
    expect(r.safeMatches.every((m) => m.observationId !== 'obs-001')).toBe(true);
  });
  it('safe match preserved in safeMatches', () => {
    const evidence = makeHistoricalEvidence();
    const r = safety.check(evidence, NOW);
    expect(r.safeMatches.length).toBeGreaterThanOrEqual(1);
  });
  it('NaN strength generates recoverable failure (not abort)', () => {
    const r = safety.check(makeHistoricalEvidence({ strength: NaN }), NOW);
    expect(r.failures.some((f) => f.code === 'HISTORICAL_EVIDENCE_INVALID')).toBe(true);
    expect(r.failures.every((f) => f.recoverable)).toBe(true);
    expect(r.safe).toBe(true);
  });
  it('Infinity confidence generates recoverable failure', () => {
    const r = safety.check(makeHistoricalEvidence({ confidence: Infinity }), NOW);
    expect(r.failures.some((f) => f.code === 'HISTORICAL_EVIDENCE_INVALID')).toBe(true);
    expect(r.safe).toBe(true);
  });
  it('invalid requestedAt produces non-recoverable failure', () => {
    const r = safety.check(makeHistoricalEvidence(), 'not-a-date');
    expect(r.safe).toBe(false);
    expect(r.failures.some((f) => !f.recoverable)).toBe(true);
  });
});

// ===========================================================================
// 006J-E: Historical evidence adapter
// ===========================================================================

describe('006J-E: HistoricalEvidenceAdapter', () => {
  let adapter: HistoricalEvidenceAdapter;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ providers: [HistoricalEvidenceAdapter] }).compile();
    adapter = mod.get(HistoricalEvidenceAdapter);
  });

  it('all EvidenceSignal fields are preserved exactly', () => {
    const ev = makeHistoricalEvidence();
    const raw = adapter.toRawEvidence(ev);
    expect(raw.id).toBe(ev.id);
    expect(raw.source).toBe(ev.source);
    expect(raw.category).toBe(ev.category);
    expect(raw.direction).toBe(ev.direction);
    expect(raw.strength).toBe(ev.strength);
    expect(raw.confidence).toBe(ev.confidence);
    expect(raw.reliability).toBe(ev.reliability);
    expect(raw.dataQuality).toBe(ev.dataQuality);
    expect(raw.timestamp).toBe(ev.timestamp);
    expect(raw.timeframe).toBe(ev.timeframe);
    expect(raw.provenance).toBe(ev.provenance);
  });
  it('result is frozen (immutable)', () => {
    const raw = adapter.toRawEvidence(makeHistoricalEvidence());
    expect(Object.isFrozen(raw)).toBe(true);
  });
  it('BULLISH direction preserved', () => { expect(adapter.toRawEvidence(makeHistoricalEvidence({ direction: 'BULLISH' })).direction).toBe('BULLISH'); });
  it('BEARISH direction preserved', () => { expect(adapter.toRawEvidence(makeHistoricalEvidence({ direction: 'BEARISH' })).direction).toBe('BEARISH'); });
  it('NEUTRAL direction preserved', () => { expect(adapter.toRawEvidence(makeHistoricalEvidence({ direction: 'NEUTRAL' })).direction).toBe('NEUTRAL'); });
  it('UNKNOWN direction preserved', () => { expect(adapter.toRawEvidence(makeHistoricalEvidence({ direction: 'UNKNOWN' })).direction).toBe('UNKNOWN'); });
  it('category is always HISTORICAL', () => { expect(adapter.toRawEvidence(makeHistoricalEvidence()).category).toBe('HISTORICAL'); });
});

// ===========================================================================
// 006J-E: Historical match adapter
// ===========================================================================

describe('006J-E: HistoricalMatchAdapter', () => {
  let adapter: HistoricalMatchAdapter;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ providers: [HistoricalMatchAdapter] }).compile();
    adapter = mod.get(HistoricalMatchAdapter);
  });

  it('converts one match correctly', () => {
    const ev = makeHistoricalEvidence();
    const matches = adapter.toHistoricalMatches(ev.matches, ev);
    expect(matches).toHaveLength(1);
    expect(matches[0].patternId).toBe('obs-001');
    expect(matches[0].similarity).toBeCloseTo(0.92, 4);
    expect(matches[0].similarity).toBeGreaterThanOrEqual(0);
    expect(matches[0].similarity).toBeLessThanOrEqual(1);
  });
  it('BULLISH trend → outcomeDirection BULLISH', () => {
    const ev = makeHistoricalEvidence();
    const matches = adapter.toHistoricalMatches(ev.matches, ev);
    expect(matches[0].outcomeDirection).toBe('BULLISH');
  });
  it('BEARISH trend → outcomeDirection BEARISH', () => {
    const bearishObs = createPatternObservationFixture({ marketState: { trend: 'BEARISH', momentum: 'BEARISH', volatility: 'NORMAL', volume: 'DISTRIBUTION', structure: 'BEARISH', regime: 'TRENDING_BEARISH' } });
    const ev = makeHistoricalEvidence({ matches: Object.freeze([Object.freeze({ observationId: 'obs-b', observationKey: 'k', identityHash: 'h', rank: 1, score: { vectorSimilarity: 0.85, featureSimilarity: 0.80, semanticSimilarity: 0.90, qualityAdjustment: 0.92, availabilityPenalty: 1.0, finalSimilarity: 0.85 }, observation: bearishObs, storedAt: HISTORICAL, observedAt: HISTORICAL })]) });
    const matches = adapter.toHistoricalMatches(ev.matches, ev);
    expect(matches[0].outcomeDirection).toBe('BEARISH');
  });
  it('empty matches produces empty array', () => {
    const ev = makeHistoricalEvidence({ matches: Object.freeze([]) });
    expect(adapter.toHistoricalMatches(ev.matches, ev)).toHaveLength(0);
  });
  it('all outcomeStrength values clamped to [0, 1]', () => {
    const ev = makeHistoricalEvidence();
    const matches = adapter.toHistoricalMatches(ev.matches, ev);
    for (const m of matches) {
      expect(m.outcomeStrength).toBeGreaterThanOrEqual(0);
      expect(m.outcomeStrength).toBeLessThanOrEqual(1);
    }
  });
  it('all similarity values clamped to [0, 1]', () => {
    const ev = makeHistoricalEvidence();
    const matches = adapter.toHistoricalMatches(ev.matches, ev);
    for (const m of matches) {
      expect(m.similarity).toBeGreaterThanOrEqual(0);
      expect(m.similarity).toBeLessThanOrEqual(1);
    }
  });
  it('result is frozen', () => {
    const ev = makeHistoricalEvidence();
    expect(Object.isFrozen(adapter.toHistoricalMatches(ev.matches, ev))).toBe(true);
  });
});

// ===========================================================================
// 006J-F: Evidence integration / merge
// ===========================================================================

describe('006J-F: EvidenceIntegrationService', () => {
  let svc: EvidenceIntegrationService;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ providers: [EvidenceIntegrationService] }).compile();
    svc = mod.get(EvidenceIntegrationService);
  });

  it('existing + historical → both in result', () => {
    const existing = [makeRawEvidence({ id: 'ev-1' })];
    const hist = makeRawEvidence({ id: 'hist-1', category: 'HISTORICAL' });
    const merged = svc.merge(existing, hist);
    expect(merged).toHaveLength(2);
    expect(merged.map((e) => e.id)).toContain('ev-1');
    expect(merged.map((e) => e.id)).toContain('hist-1');
  });
  it('historical=null → only existing in result', () => {
    const merged = svc.merge([makeRawEvidence({ id: 'ev-1' })], null);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('ev-1');
  });
  it('existing=[], historical present → only historical', () => {
    const merged = svc.merge([], makeRawEvidence({ id: 'hist-1' }));
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('hist-1');
  });
  it('both empty / null → empty array', () => {
    expect(svc.merge([], null)).toHaveLength(0);
  });
  it('duplicate IDs: first wins (existing beats historical)', () => {
    const existing = [makeRawEvidence({ id: 'dup-id', direction: 'BULLISH' })];
    const hist = makeRawEvidence({ id: 'dup-id', direction: 'BEARISH' });
    const merged = svc.merge(existing, hist);
    expect(merged).toHaveLength(1);
    expect(merged[0].direction).toBe('BULLISH');
  });
  it('existing deduplication: only first occurrence kept', () => {
    const existing = [makeRawEvidence({ id: 'dup' }), makeRawEvidence({ id: 'dup' }), makeRawEvidence({ id: 'unique' })];
    const merged = svc.merge(existing, null);
    expect(merged).toHaveLength(2);
  });
  it('result is frozen', () => {
    const merged = svc.merge([makeRawEvidence()], makeRawEvidence({ id: 'hist-1' }));
    expect(Object.isFrozen(merged)).toBe(true);
  });
  it('existing evidence order is preserved', () => {
    const existing = [makeRawEvidence({ id: 'ev-a' }), makeRawEvidence({ id: 'ev-b' }), makeRawEvidence({ id: 'ev-c' })];
    const merged = svc.merge(existing, null);
    expect(merged.map((e) => e.id)).toEqual(['ev-a', 'ev-b', 'ev-c']);
  });
  it('BULLISH + BEARISH evidence → both preserved (no conflict resolution here)', () => {
    const existing = [makeRawEvidence({ id: 'bull', direction: 'BULLISH' })];
    const hist = makeRawEvidence({ id: 'bear', direction: 'BEARISH', category: 'HISTORICAL' });
    const merged = svc.merge(existing, hist);
    expect(merged).toHaveLength(2);
    expect(merged.map((e) => e.direction)).toContain('BULLISH');
    expect(merged.map((e) => e.direction)).toContain('BEARISH');
  });
});

// ===========================================================================
// 006J-K: Integration orchestrator (end-to-end)
// ===========================================================================

describe('006J-K: ScenarioIntegrationService (Integration)', () => {
  let service: ScenarioIntegrationService;

  beforeEach(async () => {
    const mod = await Test.createTestingModule({
      providers: [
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
    service = mod.get(ScenarioIntegrationService);
  });

  // ---- Normal path ----------------------------------------------------------

  it('SUCCESS: valid request with history → status SUCCESS', () => {
    const result = service.execute(makeRequest());
    expect(result.success).toBe(true);
    expect(result.status).toBe('SUCCESS');
    expect(result.pipelineResult).not.toBeNull();
    expect(result.historicalContext.injected).toBe(true);
  });

  it('SUCCESS: pipelineResult has AstraDecision', () => {
    const result = service.execute(makeRequest());
    expect(result.pipelineResult?.decision).toBeDefined();
    expect(result.pipelineResult?.integrityValid).toBe(true);
  });

  it('SUCCESS: integrationId is a UUID', () => {
    const result = service.execute(makeRequest());
    expect(result.integrationId).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('SUCCESS: requestId echoed', () => {
    const result = service.execute(makeRequest({ requestId: 'my-req-123' }));
    expect(result.requestId).toBe('my-req-123');
  });

  it('SUCCESS: provenance fields populated', () => {
    const result = service.execute(makeRequest());
    expect(result.provenance.integrationContractVersion).toBe('006J-1.0');
    expect(result.provenance.integrationSchemaVersion).toBe('006J-SCHEMA-1');
    expect(result.provenance.historicalInjected).toBe(true);
    expect(result.provenance.historicalMatchCount).toBeGreaterThan(0);
  });

  it('SUCCESS: latencyMs is >= 0', () => {
    expect(service.execute(makeRequest()).latencyMs).toBeGreaterThanOrEqual(0);
  });

  // ---- DEGRADED: no history ------------------------------------------------

  it('DEGRADED: null similarityResult → status DEGRADED', () => {
    const result = service.execute(makeRequest({ similarityResult: null }));
    expect(result.success).toBe(true);
    expect(result.status).toBe('DEGRADED');
    expect(result.historicalContext.injected).toBe(false);
    expect(result.pipelineResult).not.toBeNull();
  });

  it('DEGRADED: UNAVAILABLE 006I status → DEGRADED not REJECTED', () => {
    const r = makeSimilarityResult({ success: false, status: 'UNAVAILABLE', evidence: null });
    const result = service.execute(makeRequest({ similarityResult: r }));
    expect(result.status).toBe('DEGRADED');
    expect(result.pipelineResult).not.toBeNull();
  });

  it('DEGRADED: NO_HISTORY status → DEGRADED', () => {
    const r = makeSimilarityResult({ success: false, status: 'NO_HISTORY', evidence: null });
    const result = service.execute(makeRequest({ similarityResult: r }));
    expect(result.status).toBe('DEGRADED');
  });

  it('DEGRADED: REJECTED 006I status → DEGRADED', () => {
    const r = makeSimilarityResult({ success: false, status: 'REJECTED', evidence: null });
    const result = service.execute(makeRequest({ similarityResult: r }));
    expect(result.status).toBe('DEGRADED');
    expect(result.pipelineResult).not.toBeNull();
  });

  it('DEGRADED: timeframe mismatch → DEGRADED (not REJECTED)', () => {
    const result = service.execute(makeRequest({ currentTimeframe: '1D' }));
    expect(result.status).toBe('DEGRADED');
    expect(result.pipelineResult).not.toBeNull();
  });

  // ---- REJECTED: invalid request -------------------------------------------

  it('REJECTED: empty requestId → REJECTED, pipelineResult=null', () => {
    const result = service.execute(makeRequest({ requestId: '' }));
    expect(result.success).toBe(false);
    expect(result.status).toBe('REJECTED');
    expect(result.pipelineResult).toBeNull();
  });

  it('REJECTED: null existingEvidence → REJECTED', () => {
    const result = service.execute(makeRequest({ existingEvidence: null as any }));
    expect(result.status).toBe('REJECTED');
    expect(result.pipelineResult).toBeNull();
  });

  it('REJECTED: null keyLevels → REJECTED', () => {
    const result = service.execute(makeRequest({ keyLevels: null as any }));
    expect(result.status).toBe('REJECTED');
    expect(result.pipelineResult).toBeNull();
  });

  it('REJECTED: failures array contains REQUEST_INVALID code', () => {
    const result = service.execute(makeRequest({ requestId: '' }));
    expect(result.failures.some((f) => f.code === 'REQUEST_INVALID')).toBe(true);
  });

  // ---- Evidence combination scenarios --------------------------------------

  it('BULLISH existing + BULLISH history → SUCCESS, both in evidence', () => {
    const result = service.execute(makeRequest());
    expect(result.status).toBe('SUCCESS');
    const ev = result.pipelineResult!.decision.evidence;
    expect(ev.some((e) => e.category === 'HISTORICAL')).toBe(true);
    expect(ev.some((e) => e.category === 'TECHNICAL')).toBe(true);
  });

  it('BULLISH existing + BEARISH history → both preserved (conflict stays visible)', () => {
    const bearishEv = makeHistoricalEvidence({ direction: 'BEARISH' });
    const r = makeSimilarityResult({ evidence: bearishEv });
    const result = service.execute(makeRequest({ similarityResult: r }));
    const directions = result.pipelineResult!.decision.evidence.map((e) => e.direction);
    expect(directions).toContain('BULLISH');
    expect(directions).toContain('BEARISH');
  });

  it('empty existingEvidence + valid history → DEGRADED or SUCCESS, still runs pipeline', () => {
    const result = service.execute(makeRequest({ existingEvidence: [] }));
    expect(['SUCCESS', 'DEGRADED']).toContain(result.status);
    expect(result.pipelineResult).not.toBeNull();
  });

  it('UNKNOWN direction history → does not manufacture direction', () => {
    const unknownEv = makeHistoricalEvidence({ direction: 'UNKNOWN' });
    const r = makeSimilarityResult({ evidence: unknownEv });
    const result = service.execute(makeRequest({ similarityResult: r }));
    const histEvidence = result.pipelineResult!.decision.evidence.find((e) => e.category === 'HISTORICAL');
    if (histEvidence) { expect(histEvidence.direction).toBe('UNKNOWN'); }
  });

  // ---- Self-exclusion -------------------------------------------------------

  it('self-observation excluded from historical matches', () => {
    const request = makeRequest({
      provenance: { observationId: 'obs-001', patternSnapshotVersion: '006B-SNAPSHOT-1', featureVectorVersion: '006A-VECTOR-1', historicalMemoryVersion: '006C-1.0', sourceSystems: ['ASTRA_006I'] },
    });
    const result = service.execute(request);
    const matches = result.historicalContext.historicalMatches;
    expect(matches.every((m) => m.patternId !== 'obs-001')).toBe(true);
  });

  // ---- Provenance -----------------------------------------------------------

  it('provenance.historicalObservationIds is non-empty on SUCCESS', () => {
    const result = service.execute(makeRequest());
    if (result.status === 'SUCCESS') {
      expect(result.provenance.historicalObservationIds.length).toBeGreaterThan(0);
    }
  });

  it('provenance.similarityStatus reflects 006I status', () => {
    const result = service.execute(makeRequest());
    expect(result.provenance.similarityStatus).toBe('SUCCESS');
  });

  it('provenance.currentTimeframe matches request', () => {
    const result = service.execute(makeRequest({ currentTimeframe: '5M' }));
    expect(result.provenance.currentTimeframe).toBe('5M');
  });

  // ---- Determinism ----------------------------------------------------------

  it('same input produces same status twice', () => {
    const req = makeRequest({ requestId: 'fixed-001' });
    const r1 = service.execute(req);
    const r2 = service.execute(req);
    expect(r1.status).toBe(r2.status);
    expect(r1.historicalContext.injected).toBe(r2.historicalContext.injected);
    expect(r1.historicalContext.matchCount).toBe(r2.historicalContext.matchCount);
  });

  it('same input 5 times → same decision direction each time', () => {
    const req = makeRequest({ requestId: 'stability-test' });
    const directions = Array.from({ length: 5 }, () => service.execute(req).pipelineResult?.decision.direction);
    expect(new Set(directions).size).toBe(1);
  });

  // ---- Integrity gate -------------------------------------------------------

  it('AstraDecision passes 006E integrity gate on SUCCESS', () => {
    const result = service.execute(makeRequest());
    expect(result.pipelineResult?.integrityValid).toBe(true);
    expect(result.pipelineResult?.integrityViolations).toHaveLength(0);
  });

  it('decision.evidence scores are all in [0, 1]', () => {
    const decision = service.execute(makeRequest()).pipelineResult!.decision;
    for (const ev of decision.evidence) {
      expect(ev.strength).toBeGreaterThanOrEqual(0);    expect(ev.strength).toBeLessThanOrEqual(1);
      expect(ev.confidence).toBeGreaterThanOrEqual(0);  expect(ev.confidence).toBeLessThanOrEqual(1);
      expect(ev.reliability).toBeGreaterThanOrEqual(0); expect(ev.reliability).toBeLessThanOrEqual(1);
      expect(ev.dataQuality).toBeGreaterThanOrEqual(0); expect(ev.dataQuality).toBeLessThanOrEqual(1);
    }
  });

  it('historicalContext always present in result', () => {
    expect(service.execute(makeRequest()).historicalContext).toBeDefined();
    expect(service.execute(makeRequest({ similarityResult: null })).historicalContext).toBeDefined();
  });

  // ---- Failure isolation ---------------------------------------------------

  it('UNAVAILABLE history → pipeline still produces a decision', () => {
    const r = makeSimilarityResult({ status: 'UNAVAILABLE', evidence: null, success: false });
    const result = service.execute(makeRequest({ similarityResult: r }));
    expect(result.pipelineResult).not.toBeNull();
    expect(result.pipelineResult?.decision).toBeDefined();
  });

  it('failures array is always an array (never null)', () => {
    expect(Array.isArray(service.execute(makeRequest()).failures)).toBe(true);
    expect(Array.isArray(service.execute(makeRequest({ requestId: '' })).failures)).toBe(true);
  });
});
