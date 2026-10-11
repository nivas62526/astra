/**
 * ASTRA 006J-K -- Scenario Integration Service (Orchestrator)
 *
 * Executes the complete 006J pipeline:
 *
 *   1. Input validation (006J-B)
 *   2. 006I status gate — skip history if unavailable/rejected
 *   3. Compatibility check (006J-C)
 *   4. Temporal safety gate (006J-D)
 *   5. Evidence adaptation (006J-E)
 *   6. Evidence merge (006J-F)
 *   7. DecisionPipelineInput assembly
 *   8. 006E DecisionPipeline.execute()
 *   9. Provenance construction
 *
 * Failure isolation:
 *   - Stage 1 failure          → REJECTED, pipelineResult=null
 *   - Stages 3-5 failure       → DEGRADED (run 006E without history)
 *   - Stage 8 failure          → PIPELINE_FAILED, pipelineResult=null
 *   - Stage 8 integrity fail   → PIPELINE_FAILED
 *
 * "Historical failure ≠ ASTRA decision failure."
 */

import { Injectable } from '@nestjs/common';

import { DecisionPipeline } from '../decision/decision-pipeline';
import { DecisionPipelineInput } from '../decision/decision-pipeline.types';
import { RawEvidenceInput } from '../decision/evidence-normalization.types';

import {
  ScenarioIntegrationRequest,
  ScenarioIntegrationResult,
  IntegrationHistoricalContext,
  IntegrationProvenance,
  IntegrationFailure,
  IntegrationStatus,
  INTEGRATION_CONTRACT_VERSION,
  INTEGRATION_SCHEMA_VERSION,
  INTEGRATION_RESULT_VERSION,
} from './scenario-integration.types';

import { ScenarioIntegrationSchemaService } from './scenario-integration.schema';
import { IntegrationCompatibilityService }  from './compatibility/integration-compatibility.service';
import { IntegrationSafetyService }         from './safety/integration-safety.service';
import { HistoricalEvidenceAdapter }        from './adapters/historical-evidence.adapter';
import { HistoricalMatchAdapter }           from './adapters/historical-match.adapter';
import { EvidenceIntegrationService }       from './integration/evidence-integration.service';

import {
  HistoricalSimilarityEvidence,
  HistoricalSimilarityResult,
} from '../similarity/similarity.types';

import { HistoricalMatch } from '../decision/historical-calibration.types';

@Injectable()
export class ScenarioIntegrationService {
  constructor(
    private readonly schema:         ScenarioIntegrationSchemaService,
    private readonly compatibility:  IntegrationCompatibilityService,
    private readonly safety:         IntegrationSafetyService,
    private readonly evidenceAdapter: HistoricalEvidenceAdapter,
    private readonly matchAdapter:   HistoricalMatchAdapter,
    private readonly merger:         EvidenceIntegrationService,
    private readonly pipeline:       DecisionPipeline,
  ) {}

  // ---------------------------------------------------------------------------
  // Primary entry point
  // ---------------------------------------------------------------------------

  execute(request: ScenarioIntegrationRequest): ScenarioIntegrationResult {
    const t0 = Date.now();
    const integrationId = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    const failures: IntegrationFailure[] = [];

    // -------------------------------------------------------------------------
    // Stage 1: Input validation
    // -------------------------------------------------------------------------
    const schemaResult = this.schema.validateRequest(request);
    if (!schemaResult.valid) {
      for (const v of schemaResult.violations) {
        failures.push({ code: 'REQUEST_INVALID', message: v, stage: 'input-validation', recoverable: false });
      }
      return this.buildResult('REJECTED', integrationId, request, null, this.emptyContext(null, 'input-validation-failed'), failures, t0, timestamp);
    }

    // -------------------------------------------------------------------------
    // Stage 2-5: Historical evidence extraction
    // -------------------------------------------------------------------------
    const { context, newFailures } = this.extractHistoricalContext(
      request.similarityResult,
      request.currentTimeframe,
      request.requestedAt,
      request.provenance.observationId ?? undefined,
    );
    failures.push(...newFailures);

    // -------------------------------------------------------------------------
    // Stage 6: Merge evidence
    // -------------------------------------------------------------------------
    const combined = this.merger.merge(
      request.existingEvidence,
      context.evidenceInput,
    );

    // -------------------------------------------------------------------------
    // Stage 7: Assemble DecisionPipelineInput
    // -------------------------------------------------------------------------
    const pipelineInput: DecisionPipelineInput = {
      rawEvidence:       combined,
      riskContext:       request.riskContext,
      historicalMatches: context.historicalMatches,
      currentRegime:     request.currentRegime,
      currentTimeframe:  request.currentTimeframe,
      keyLevels:         request.keyLevels,
      provenance:        request.provenance,
    };

    // -------------------------------------------------------------------------
    // Stage 8: Execute 006E pipeline
    // -------------------------------------------------------------------------
    let pipelineResult;
    try {
      pipelineResult = this.pipeline.execute(pipelineInput);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown pipeline error';
      failures.push({ code: 'PIPELINE_EXECUTION_FAILED', message: msg, stage: 'decision-pipeline', recoverable: false });
      return this.buildResult('PIPELINE_FAILED', integrationId, request, null, context, failures, t0, timestamp);
    }

    if (!pipelineResult.integrityValid) {
      const msg = `Integrity violations: ${pipelineResult.integrityViolations.join('; ')}`;
      failures.push({ code: 'PIPELINE_INTEGRITY_FAILED', message: msg, stage: 'decision-pipeline', recoverable: false });
      return this.buildResult('PIPELINE_FAILED', integrationId, request, pipelineResult, context, failures, t0, timestamp);
    }

    // -------------------------------------------------------------------------
    // Status
    // -------------------------------------------------------------------------
    const status: IntegrationStatus = context.injected ? 'SUCCESS' : 'DEGRADED';

    return this.buildResult(status, integrationId, request, pipelineResult, context, failures, t0, timestamp);
  }

  // ---------------------------------------------------------------------------
  // Historical context extraction (stages 2–5)
  // ---------------------------------------------------------------------------

  private extractHistoricalContext(
    similarityResult: HistoricalSimilarityResult | null,
    currentTimeframe: string,
    requestedAt: string,
    currentObservationId?: string,
  ): { context: IntegrationHistoricalContext; newFailures: IntegrationFailure[] } {
    const failures: IntegrationFailure[] = [];

    // 2. Null check — no 006I result at all
    if (!similarityResult) {
      return { context: this.emptyContext(null, 'no-similarity-result'), newFailures: [] };
    }

    // 3. Status gate
    if (!this.compatibility.isEligibleStatus(similarityResult.status)) {
      const reason = `006I status '${similarityResult.status}' is not eligible for integration`;
      failures.push({
        code: similarityResult.status === 'REJECTED' ? 'SIMILARITY_REJECTED' : 'SIMILARITY_UNAVAILABLE',
        message: reason,
        stage: 'status-gate',
        recoverable: true,
      });
      return { context: this.emptyContext(similarityResult, reason), newFailures: failures };
    }

    // 4. Null evidence check (SUCCESS with null evidence is a contract violation)
    const evidence = similarityResult.evidence;
    if (!evidence) {
      failures.push({ code: 'SIMILARITY_RESULT_NULL', message: '006I status is SUCCESS/PARTIAL but evidence is null', stage: 'evidence-gate', recoverable: true });
      return { context: this.emptyContext(similarityResult, 'evidence-null'), newFailures: failures };
    }

    // 5. Compatibility check
    const compatResult = this.compatibility.check(similarityResult, currentTimeframe);
    if (!compatResult.compatible) {
      failures.push(...compatResult.failures);
      return { context: this.emptyContext(similarityResult, 'compatibility-failed'), newFailures: failures };
    }

    // 6. Safety check
    const safetyResult = this.safety.check(evidence, requestedAt, currentObservationId);
    failures.push(...safetyResult.failures);

    if (!safetyResult.safe) {
      return { context: this.emptyContext(similarityResult, 'safety-failed'), newFailures: failures };
    }

    // 7. Adapt evidence → RawEvidenceInput
    let evidenceInput: RawEvidenceInput;
    try {
      evidenceInput = this.evidenceAdapter.toRawEvidence(evidence);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Evidence adapter failed';
      failures.push({ code: 'EVIDENCE_ADAPTER_FAILED', message: msg, stage: 'evidence-adapter', recoverable: true });
      return { context: this.emptyContext(similarityResult, 'evidence-adapter-failed'), newFailures: failures };
    }

    // 8. Adapt matches → HistoricalMatch[]
    let historicalMatches: readonly HistoricalMatch[];
    try {
      historicalMatches = this.matchAdapter.toHistoricalMatches(safetyResult.safeMatches, evidence);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Match adapter failed';
      failures.push({ code: 'MATCH_ADAPTER_FAILED', message: msg, stage: 'match-adapter', recoverable: true });
      historicalMatches = [];
    }

    return {
      context: Object.freeze<IntegrationHistoricalContext>({
        similarityResult,
        evidenceInput,
        historicalMatches,
        matchCount: safetyResult.safeMatches.length,
        injected: true,
        skipReason: null,
      }),
      newFailures: failures,
    };
  }

  // ---------------------------------------------------------------------------
  // Builders
  // ---------------------------------------------------------------------------

  private emptyContext(
    similarityResult: HistoricalSimilarityResult | null,
    skipReason: string,
  ): IntegrationHistoricalContext {
    return Object.freeze({
      similarityResult,
      evidenceInput: null,
      historicalMatches: Object.freeze([]),
      matchCount: 0,
      injected: false,
      skipReason,
    });
  }

  private buildResult(
    status: IntegrationStatus,
    integrationId: string,
    request: ScenarioIntegrationRequest,
    pipelineResult: ReturnType<DecisionPipeline['execute']> | null,
    context: IntegrationHistoricalContext,
    failures: IntegrationFailure[],
    t0: number,
    timestamp: string,
  ): ScenarioIntegrationResult {
    const latencyMs = Date.now() - t0;

    // Extract observation IDs from evidence for provenance
    const histObsIds: string[] = context.historicalMatches.map((m) => m.patternId);

    const provenance: IntegrationProvenance = Object.freeze({
      integrationContractVersion: INTEGRATION_CONTRACT_VERSION,
      integrationSchemaVersion:   INTEGRATION_SCHEMA_VERSION,
      decisionContractVersion:    pipelineResult?.decision?.contractVersion ?? 'N/A',
      similarityContractVersion:  context.similarityResult?.evidence
        ? 'ASTRA_006I_HISTORICAL_SIMILARITY'
        : 'N/A',
      requestId:              request.requestId,
      integrationId,
      generatedAt:            timestamp,
      currentTimeframe:       request.currentTimeframe,
      currentRegime:          request.currentRegime,
      historicalInjected:     context.injected,
      historicalMatchCount:   context.matchCount,
      historicalObservationIds: Object.freeze([...histObsIds]),
      historicalEvidenceQuality: context.similarityResult?.evidence?.evidenceQuality ?? 'UNAVAILABLE',
      similarityStatus:       context.similarityResult?.status ?? 'N/A',
      integrationStatus:      status,
      latencyMs,
    });

    return Object.freeze<ScenarioIntegrationResult>({
      success:          status === 'SUCCESS' || status === 'DEGRADED',
      status,
      integrationId,
      requestId:        request.requestId,
      pipelineResult:   pipelineResult ? Object.freeze(pipelineResult) : null,
      historicalContext: context,
      provenance,
      failures:         Object.freeze([...failures]),
      latencyMs,
      timestamp,
    });
  }
}
