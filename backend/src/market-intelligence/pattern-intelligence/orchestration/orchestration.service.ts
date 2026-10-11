/**
 * ASTRA 006K-K — Pattern Intelligence Orchestration Service
 *
 * The production runtime conductor. Executes the full pipeline:
 *
 *   1. Input Validation          (006K-B)
 *   2. Feature Extraction        (006H-G bridge)
 *   3. Inference                 (006H)
 *   4. Historical Similarity     (006I)
 *   5. Scenario Integration      (006J → 006E internally)
 *   6. Integrity                 (006K-I gate)
 *
 * Failure isolation:
 *   - INFERENCE failure   → DEGRADED (pipeline continues)
 *   - SIMILARITY failure  → DEGRADED (pipeline continues)
 *   - INTEGRATION failure → PIPELINE_FAILED
 *   - REQUEST invalid     → REJECTED
 *
 * "One failed intelligence source must not destroy the decision pipeline."
 *
 * PatternObservation field paths (verified against real source):
 *   snap.contractVersion           top-level
 *   snap.metadata.snapshotVersion  version metadata
 *   snap.metadata.vectorVersion    version metadata
 *   snap.metadata.featureVocabularyVersion
 *   snap.identity.symbol/exchange/timeframe/timestamp/assetType/currency
 *   snap.featureVector             numerical feature vector
 *   snap.quality                   observation quality
 */

import { Injectable } from '@nestjs/common';

import { PatternObservation } from '../features/pattern-feature.types';

import {
  InferenceOrchestrator,
  InferenceOrchestratorInput,
} from '../inference/engines/inference-orchestrator';
import {
  FeatureExtractionEngine,
  SnapshotFeatureData,
} from '../inference/engines/feature-extraction.engine';
import { InferenceResult }         from '../inference/inference.types';

import {
  HistoricalPatternSimilarityService,
} from '../similarity/historical-pattern-similarity.service';
import { createSimilarityQuery } from '../similarity/similarity-contract';
import { HistoricalSimilarityResult } from '../similarity/similarity.types';

import {
  ScenarioIntegrationService,
} from '../scenario-integration/scenario-integration.service';
import {
  ScenarioIntegrationRequest,
} from '../scenario-integration/scenario-integration.types';

import { RawEvidenceInput } from '../decision/evidence-normalization.types';
import { DecisionProvenance } from '../decision/decision-model.types';

import { OrchestrationSchemaService } from './orchestration.schema';

import {
  OrchestrationRequest,
  OrchestrationResult,
  OrchestrationFailure,
  OrchestrationFailureCode,
  OrchestrationProvenance,
  OrchestrationStage,
  OrchestrationStageRecord,
  OrchestrationStageStatus,
  OrchestrationStatus,
  ORCHESTRATION_CONTRACT_VERSION,
  ORCHESTRATION_SCHEMA_VERSION,
  ORCHESTRATION_REQUIRED_FEATURE_CONTRACT,
  ORCHESTRATION_REQUIRED_VECTOR_VERSION,
  ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION,
  ORCHESTRATION_REQUIRED_INFERENCE_VERSION,
  ORCHESTRATION_REQUIRED_SIMILARITY_VERSION,
  ORCHESTRATION_REQUIRED_INTEGRATION_VERSION,
  ORCHESTRATION_REQUIRED_DECISION_VERSION,
} from './orchestration.types';

// ---------------------------------------------------------------------------
// Stage timer helper
// ---------------------------------------------------------------------------

interface StageTimer {
  stage: OrchestrationStage;
  startedAt: string;
  startMs: number;
}

function startStage(stage: OrchestrationStage): StageTimer {
  return { stage, startedAt: new Date().toISOString(), startMs: Date.now() };
}

function endStage(
  timer: StageTimer,
  status: OrchestrationStageStatus,
  failureCode: OrchestrationFailureCode | null = null,
  failureMessage: string | null = null,
): OrchestrationStageRecord {
  const completedAt = new Date().toISOString();
  const latencyMs   = Date.now() - timer.startMs;
  return Object.freeze({
    stage:          timer.stage,
    status,
    startedAt:      timer.startedAt,
    completedAt,
    latencyMs,
    failureCode,
    failureMessage,
  });
}

// ---------------------------------------------------------------------------
// Orchestration Service
// ---------------------------------------------------------------------------

@Injectable()
export class OrchestrationService {
  constructor(
    private readonly schema:       OrchestrationSchemaService,
    private readonly featureExtractor: FeatureExtractionEngine,
    private readonly inferenceOrchestrator: InferenceOrchestrator,
    private readonly similarityService: HistoricalPatternSimilarityService,
    private readonly integrationService: ScenarioIntegrationService,
  ) {}

  // ---------------------------------------------------------------------------
  // Primary entry point
  // ---------------------------------------------------------------------------

  async execute(request: OrchestrationRequest): Promise<OrchestrationResult> {
    const t0             = Date.now();
    const orchestrationId = crypto.randomUUID();
    const timestamp       = new Date().toISOString();
    const failures: OrchestrationFailure[] = [];
    const stages:   OrchestrationStageRecord[] = [];

    // -------------------------------------------------------------------------
    // Stage 1: Input validation
    // -------------------------------------------------------------------------
    const valTimer = startStage('INPUT_VALIDATION');
    const validation = this.schema.validate(request);
    if (!validation.valid) {
      stages.push(endStage(valTimer, 'FAILED', 'REQUEST_INVALID', validation.violations.join('; ')));
      for (const v of validation.violations) {
        failures.push({ code: 'REQUEST_INVALID', message: v, stage: 'INPUT_VALIDATION', recoverable: false });
      }
      return this.buildResult(
        'REJECTED', orchestrationId, request, null, failures, stages, t0, timestamp,
      );
    }
    stages.push(endStage(valTimer, 'SUCCESS'));

    const snap = request.snapshot;

    // -------------------------------------------------------------------------
    // Stage 2: Feature extraction (006B → 006H bridge)
    // -------------------------------------------------------------------------
    const featTimer = startStage('FEATURE_EXTRACTION');
    let snapshotFeatureData: SnapshotFeatureData;
    try {
      if (!snap.featureVector || !Array.isArray(snap.featureVector.names) || !Array.isArray(snap.featureVector.values)) {
        throw new Error('PatternObservation featureVector is missing or malformed');
      }
      snapshotFeatureData = {
        featureNames: snap.featureVector.names,
        featureValues: snap.featureVector.values,
        featureAvailability: (snap.featureVector.availability ?? []).map((a) =>
          typeof a === 'string' ? a : (a as any).state ?? 'AVAILABLE',
        ),
      };
      const extraction = this.featureExtractor.extract(snapshotFeatureData);
      if (!extraction.success) {
        throw new Error(`Feature extraction validation failed: ${extraction.violations.join('; ')}`);
      }
      stages.push(endStage(featTimer, 'SUCCESS'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Feature extraction failed';
      stages.push(endStage(featTimer, 'FAILED', 'FEATURE_EXTRACTION_FAILED', msg));
      failures.push({ code: 'FEATURE_EXTRACTION_FAILED', message: msg, stage: 'FEATURE_EXTRACTION', recoverable: false });
      return this.buildResult('PIPELINE_FAILED', orchestrationId, request, null, failures, stages, t0, timestamp);
    }

    // -------------------------------------------------------------------------
    // Stage 3: 006H Inference (soft failure → DEGRADED)
    // -------------------------------------------------------------------------
    const inferTimer = startStage('INFERENCE');
    let inferenceResult: InferenceResult;
    try {
      const inferenceInput: InferenceOrchestratorInput = {
        requestId:         request.requestId,
        observationId:     request.observationId,
        modelVersion:      request.modelVersion,
        artifactVersion:   request.artifactVersion,
        source:            request.inferenceSource,
        snapshotFeatures:  snapshotFeatureData,
        snapshotRef: {
          snapshotVersion:          snap.metadata?.snapshotVersion ?? ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION,
          contractVersion:          snap.contractVersion,
          vectorVersion:            snap.metadata?.vectorVersion ?? ORCHESTRATION_REQUIRED_VECTOR_VERSION,
          featureVocabularyVersion: snap.metadata?.featureVocabularyVersion ?? '',
          timestamp:                snap.identity.timestamp,
          symbol:                   snap.identity.symbol,
          exchange:                 snap.identity.exchange,
          assetType:                snap.identity.assetType,
          currency:                 snap.identity.currency,
          timeframe:                snap.identity.timeframe,
        },
        snapshotQuality:   snap.quality?.valid ? 'FULL' : 'DEGRADED',
        evaluationVersion: request.evaluationVersion,
      };

      inferenceResult = this.inferenceOrchestrator.run(inferenceInput, request.inferenceDeps);

      if (inferenceResult.success) {
        stages.push(endStage(inferTimer, 'SUCCESS'));
      } else {
        const code = inferenceResult.status === 'UNAVAILABLE' ? 'INFERENCE_UNAVAILABLE' : 'INFERENCE_FAILED';
        const msg  = inferenceResult.errors[0]?.message ?? `006H status: ${inferenceResult.status}`;
        stages.push(endStage(inferTimer, 'DEGRADED', code, msg));
        failures.push({ code, message: msg, stage: 'INFERENCE', recoverable: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Inference exception';
      stages.push(endStage(inferTimer, 'DEGRADED', 'INFERENCE_FAILED', msg));
      failures.push({ code: 'INFERENCE_FAILED', message: msg, stage: 'INFERENCE', recoverable: true });
      // Build a synthetic unavailable result so the pipeline continues
      inferenceResult = this.syntheticInferenceResult(request.requestId, request.observationId, msg);
    }

    // -------------------------------------------------------------------------
    // Stage 4: 006I Historical Similarity (soft failure → DEGRADED)
    // -------------------------------------------------------------------------
    const simTimer = startStage('HISTORICAL_SIMILARITY');
    let similarityResult: HistoricalSimilarityResult | null = null;
    try {
      const query = createSimilarityQuery(snap, {
        requestId:   request.requestId,
        requestedAt: request.requestedAt,
        excludeObservationId: request.observationId,
        filters: {
          timeframe: snap.identity.timeframe as string,
        },
      });
      similarityResult = await this.similarityService.findSimilar(query);

      if (similarityResult.status === 'SUCCESS' || similarityResult.status === 'PARTIAL') {
        stages.push(endStage(simTimer, 'SUCCESS'));
      } else {
        const code: OrchestrationFailureCode =
          similarityResult.status === 'UNAVAILABLE' ? 'SIMILARITY_UNAVAILABLE' : 'SIMILARITY_FAILED';
        const msg = similarityResult.failures[0]?.message ?? `006I status: ${similarityResult.status}`;
        stages.push(endStage(simTimer, 'DEGRADED', code, msg));
        failures.push({ code, message: msg, stage: 'HISTORICAL_SIMILARITY', recoverable: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Similarity exception';
      stages.push(endStage(simTimer, 'DEGRADED', 'SIMILARITY_FAILED', msg));
      failures.push({ code: 'SIMILARITY_FAILED', message: msg, stage: 'HISTORICAL_SIMILARITY', recoverable: true });
      similarityResult = null;
    }

    // -------------------------------------------------------------------------
    // Stage 5: 006J Scenario Integration (includes 006E)
    // -------------------------------------------------------------------------
    const intTimer = startStage('SCENARIO_INTEGRATION');

    // Build existing evidence: additional caller evidence + inference evidence
    const existingEvidence: RawEvidenceInput[] = [...request.additionalEvidence];
    if (inferenceResult.success && inferenceResult.evidence) {
      const ie = inferenceResult.evidence;
      existingEvidence.push({
        id:          ie.id,
        source:      ie.source,
        category:    ie.category,
        direction:   ie.direction,
        strength:    ie.strength,
        confidence:  ie.confidence,
        reliability: ie.reliability,
        dataQuality: ie.dataQuality,
        timestamp:   ie.timestamp,
        timeframe:   ie.timeframe,
        provenance:  ie.provenance,
      });
    }

    const provenance: Omit<DecisionProvenance, 'modelVersion' | 'contractVersion' | 'generatedAt'> = {
      observationId:          request.observationId,
      patternSnapshotVersion: snap.metadata?.snapshotVersion ?? ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION,
      featureVectorVersion:   snap.metadata?.vectorVersion ?? ORCHESTRATION_REQUIRED_VECTOR_VERSION,
      historicalMemoryVersion: ORCHESTRATION_REQUIRED_SIMILARITY_VERSION,
      sourceSystems:          Object.freeze([
        'ASTRA_006B', 'ASTRA_006H', 'ASTRA_006I', 'ASTRA_006J',
        ...request.sourceSystems,
      ]),
    };

    const integrationRequest: ScenarioIntegrationRequest = {
      similarityResult:  similarityResult,
      existingEvidence:  Object.freeze(existingEvidence),
      currentRegime:     request.currentRegime,
      currentTimeframe:  snap.identity.timeframe as string,
      keyLevels:         request.keyLevels,
      riskContext:       request.riskContext,
      provenance,
      requestId:         request.requestId,
      requestedAt:       request.requestedAt,
    };

    const integrationResult = this.integrationService.execute(integrationRequest);

    if (integrationResult.status === 'REJECTED') {
      const msg = integrationResult.failures[0]?.message ?? '006J rejected';
      stages.push(endStage(intTimer, 'FAILED', 'INTEGRATION_REJECTED', msg));
      failures.push({ code: 'INTEGRATION_REJECTED', message: msg, stage: 'SCENARIO_INTEGRATION', recoverable: false });
      return this.buildResult('PIPELINE_FAILED', orchestrationId, request, integrationResult, failures, stages, t0, timestamp);
    }

    if (integrationResult.status === 'PIPELINE_FAILED') {
      const msg = integrationResult.failures[0]?.message ?? '006J pipeline failed';
      stages.push(endStage(intTimer, 'FAILED', 'PIPELINE_EXECUTION_FAILED', msg));
      failures.push({ code: 'PIPELINE_EXECUTION_FAILED', message: msg, stage: 'SCENARIO_INTEGRATION', recoverable: false });
      return this.buildResult('PIPELINE_FAILED', orchestrationId, request, integrationResult, failures, stages, t0, timestamp);
    }

    const intStatus: OrchestrationStageStatus =
      integrationResult.status === 'SUCCESS' ? 'SUCCESS' : 'DEGRADED';
    stages.push(endStage(intTimer, intStatus));

    if (integrationResult.status === 'DEGRADED') {
      failures.push({ code: 'INTEGRATION_FAILED', message: '006J ran in DEGRADED mode (history unavailable)', stage: 'SCENARIO_INTEGRATION', recoverable: true });
    }

    // -------------------------------------------------------------------------
    // Stage 6: Integrity gate
    // -------------------------------------------------------------------------
    const integrityTimer = startStage('INTEGRITY');
    if (!integrationResult.pipelineResult?.integrityValid) {
      const violations = integrationResult.pipelineResult?.integrityViolations?.join('; ') ?? 'integrityValid=false';
      stages.push(endStage(integrityTimer, 'FAILED', 'PIPELINE_INTEGRITY_FAILED', violations));
      failures.push({ code: 'PIPELINE_INTEGRITY_FAILED', message: violations, stage: 'INTEGRITY', recoverable: false });
      return this.buildResult('PIPELINE_FAILED', orchestrationId, request, integrationResult, failures, stages, t0, timestamp);
    }
    stages.push(endStage(integrityTimer, 'SUCCESS'));

    // -------------------------------------------------------------------------
    // Determine final status
    // -------------------------------------------------------------------------
    const anyDegradedStage = stages.some((s) => s.status === 'DEGRADED');
    const finalStatus: OrchestrationStatus = anyDegradedStage ? 'DEGRADED' : 'SUCCESS';

    return this.buildResult(finalStatus, orchestrationId, request, integrationResult, failures, stages, t0, timestamp);
  }

  // ---------------------------------------------------------------------------
  // Result builder
  // ---------------------------------------------------------------------------

  private buildResult(
    status: OrchestrationStatus,
    orchestrationId: string,
    request: OrchestrationRequest,
    integrationResult: import('../scenario-integration/scenario-integration.types').ScenarioIntegrationResult | null,
    failures: OrchestrationFailure[],
    stages: OrchestrationStageRecord[],
    t0: number,
    timestamp: string,
  ): OrchestrationResult {
    const latencyMs = Date.now() - t0;
    const snap = request.snapshot;

    const inferenceStage = stages.find((s) => s.stage === 'INFERENCE');
    const simStage       = stages.find((s) => s.stage === 'HISTORICAL_SIMILARITY');

    const provenance: OrchestrationProvenance = Object.freeze({
      orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
      orchestrationSchemaVersion:   ORCHESTRATION_SCHEMA_VERSION,
      featureContractVersion:       snap?.contractVersion  ?? ORCHESTRATION_REQUIRED_FEATURE_CONTRACT,
      snapshotVersion:              snap?.metadata?.snapshotVersion ?? ORCHESTRATION_REQUIRED_SNAPSHOT_VERSION,
      inferenceVersion:             ORCHESTRATION_REQUIRED_INFERENCE_VERSION,
      similarityVersion:            ORCHESTRATION_REQUIRED_SIMILARITY_VERSION,
      integrationVersion:           ORCHESTRATION_REQUIRED_INTEGRATION_VERSION,
      decisionVersion:              ORCHESTRATION_REQUIRED_DECISION_VERSION,
      orchestrationId,
      requestId:     request.requestId,
      observationId: request.observationId ?? '',
      generatedAt:   timestamp,
      symbol:        snap?.identity?.symbol   ?? '',
      exchange:      snap?.identity?.exchange ?? '',
      timeframe:     snap?.identity?.timeframe ?? '',
      currentRegime: request.currentRegime ?? '',
      stages:        Object.freeze([...stages]),
      inferenceInjected:    inferenceStage?.status === 'SUCCESS',
      similarityInjected:   simStage?.status === 'SUCCESS',
      totalEvidenceCount:   integrationResult?.pipelineResult?.decision?.evidence?.length ?? 0,
      historicalMatchCount: integrationResult?.historicalContext?.matchCount ?? 0,
      status,
      latencyMs,
    });

    const decision = integrationResult?.pipelineResult?.decision ?? null;

    return Object.freeze<OrchestrationResult>({
      success:           status === 'SUCCESS' || status === 'DEGRADED',
      status,
      orchestrationId,
      requestId:         request.requestId,
      observationId:     request.observationId ?? '',
      integrationResult: integrationResult ? Object.freeze(integrationResult) : null,
      decision:          decision as any,
      failures:          Object.freeze([...failures]),
      provenance,
      latencyMs,
      timestamp,
    });
  }

  // ---------------------------------------------------------------------------
  // Synthetic unavailable InferenceResult
  // (keeps pipeline flowing when 006H throws)
  // ---------------------------------------------------------------------------

  private syntheticInferenceResult(
    requestId: string,
    observationId: string,
    message: string,
  ): InferenceResult {
    return Object.freeze<InferenceResult>({
      success:    false,
      status:     'UNAVAILABLE',
      inferenceId: crypto.randomUUID(),
      requestId,
      prediction: null,
      evidence:   null,
      quality:    null,
      provenance: null,
      warnings:   Object.freeze([]),
      errors:     Object.freeze([{
        code:          'INFERENCE_UNAVAILABLE',
        message,
        stage:         'orchestration',
        recoverable:   true,
        modelId:       '',
        observationId,
        timestamp:     new Date().toISOString(),
      }]),
      latency: Object.freeze({
        modelResolutionMs: 0, artifactLoadMs: 0, featurePreparationMs: 0,
        preprocessingMs: 0, predictionMs: 0, validationMs: 0, totalInferenceMs: 0,
      }),
      timestamp: new Date().toISOString(),
    });
  }
}
