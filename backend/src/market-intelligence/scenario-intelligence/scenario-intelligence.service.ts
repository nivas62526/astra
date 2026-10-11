import { Injectable } from '@nestjs/common';

import type { FusedEvidenceItem } from '../evidence-fusion/evidence-fusion.types';
import type { RiskAssessmentStatus } from '../risk-intelligence/risk-intelligence.types';
import {
  MarketScenario,
  ScenarioAvailability,
  ScenarioEvidenceReference,
  ScenarioFamily,
  ScenarioGenerationMode,
  ScenarioIntelligenceRequest,
  ScenarioIntelligenceResult,
  ScenarioStatus,
} from './scenario-intelligence.types';

const METHODOLOGY_VERSION = 'SIE-1.0' as const;

@Injectable()
export class ScenarioIntelligenceService {
  private readonly latestByInstrument = new Map<
    string,
    ScenarioIntelligenceResult
  >();

  assess(request: ScenarioIntelligenceRequest): ScenarioIntelligenceResult {
    return this.generate(request, request.mode ?? 'FULL_REASSESSMENT');
  }

  processRapid(
    request: ScenarioIntelligenceRequest,
  ): ScenarioIntelligenceResult {
    return this.generate(request, 'RAPID_UPDATE');
  }

  private generate(
    request: ScenarioIntelligenceRequest,
    mode: ScenarioGenerationMode,
  ): ScenarioIntelligenceResult {
    const asOfMs = this.timestamp(request.asOf);
    const instrumentId = this.instrumentId(request);
    const existing = this.latestByInstrument.get(instrumentId);

    if (asOfMs === null) {
      return this.unavailable(
        request,
        mode,
        'Scenario cutoff is not a valid timestamp.',
      );
    }

    if (
      mode === 'FULL_REASSESSMENT' &&
      existing &&
      this.timestamp(existing.asOf) !== null &&
      (this.timestamp(existing.asOf) as number) > asOfMs
    ) {
      return Object.freeze({
        ...existing,
        superseded: true,
        supersededByEventId: request.eventId ?? existing.supersededByEventId,
        warnings: Object.freeze([
          ...existing.warnings,
          'An older full reassessment was ignored because a newer scenario update already exists.',
        ]),
      });
    }

    const { eligible, excluded } = this.eligibleEvidence(request, asOfMs);
    const usable = eligible.length > 0;
    const limitations = this.limitations(request, usable);
    const warnings: string[] = [];

    if (excluded.length > 0) {
      warnings.push(
        'Evidence published after the scenario cutoff was excluded.',
      );
    }
    if (!usable) {
      warnings.push('No point-in-time eligible fused evidence is available.');
    }
    if (request.riskIntelligence?.status === 'BLOCKED') {
      warnings.push(
        'Stage 16 blocked directional scenarios; only the risk stress case remains actionable.',
      );
    }

    const result: ScenarioIntelligenceResult = Object.freeze({
      version: METHODOLOGY_VERSION,
      scenarioSetId: `${request.requestId}:scenario-set:${mode}`,
      requestId: request.requestId,
      instrumentId,
      asOf: request.asOf,
      mode,
      horizon: request.horizon ?? 'SHORT_TERM',
      availability: this.availability(request, usable),
      scenarios: Object.freeze(
        (['UPSIDE', 'RANGE_BOUND', 'DOWNSIDE', 'ADVERSE_SHOCK'] as const).map(
          (family) => this.scenario(request, family, eligible, usable),
        ),
      ),
      excludedEvidence: Object.freeze(excluded),
      warnings: Object.freeze(warnings),
      limitations: Object.freeze(limitations),
      methodologyVersion: METHODOLOGY_VERSION,
      superseded: false,
      supersededByEventId: null,
      provenance: Object.freeze([
        `request:${request.requestId}`,
        `cutoff:${request.asOf}`,
        `risk:${request.riskIntelligence?.assessmentId ?? 'unavailable'}`,
        `evidence-fusion:${request.evidenceFusion?.version ?? 'unavailable'}`,
      ]),
    });

    this.latestByInstrument.set(instrumentId, result);
    return result;
  }

  private scenario(
    request: ScenarioIntelligenceRequest,
    family: ScenarioFamily,
    evidence: readonly FusedEvidenceItem[],
    usable: boolean,
  ): MarketScenario {
    const support = this.references(
      evidence,
      family === 'UPSIDE'
        ? 'BULLISH'
        : family === 'DOWNSIDE'
          ? 'BEARISH'
          : undefined,
    );
    const opposing = this.references(
      evidence,
      family === 'UPSIDE'
        ? 'BEARISH'
        : family === 'DOWNSIDE'
          ? 'BULLISH'
          : undefined,
    );
    const risk = request.riskIntelligence;
    const constraints = risk?.scenarioConstraints ?? [];
    const status = this.status(family, request, usable);
    const structure =
      request.liquidityStructure?.zones.map((zone) => zone.id) ?? [];
    const names: Record<ScenarioFamily, string> = {
      UPSIDE: 'A confirmed bullish structural continuation',
      RANGE_BOUND: 'Price remaining between relevant structural areas',
      DOWNSIDE: 'A confirmed bearish structural failure',
      ADVERSE_SHOCK:
        'A sudden risk, liquidity, volatility, or verified-event shock',
    };

    return Object.freeze({
      scenarioId: `${request.requestId}:${family.toLowerCase()}`,
      instrumentId: this.instrumentId(request),
      asOf: request.asOf,
      horizon: request.horizon ?? 'SHORT_TERM',
      family,
      status,
      assumptions: Object.freeze([
        `${names[family]} is conditional on information available at or before the declared cutoff.`,
        'This is a scenario, not a prediction, recommendation, or calibrated probability forecast.',
      ]),
      triggers: Object.freeze(this.triggers(family, request)),
      invalidationConditions: Object.freeze(
        this.invalidations(family, request),
      ),
      structuralLevelReferences: Object.freeze(structure),
      supportingEvidence: Object.freeze(support),
      opposingEvidence: Object.freeze(opposing),
      riskConstraintIds: Object.freeze(constraints),
      expectedOutcome: null,
      probability: null,
      probabilityModelVersion: null,
      limitations: Object.freeze([
        'No numerical target or range is emitted because no validated range model is configured.',
        'No probability is emitted because Stage 18 calibration has not been applied.',
        ...(risk?.unknownFactors.length
          ? ['Risk factors remain unknown and limit scenario interpretation.']
          : []),
      ]),
      methodologyVersion: METHODOLOGY_VERSION,
    });
  }

  private status(
    family: ScenarioFamily,
    request: ScenarioIntelligenceRequest,
    usable: boolean,
  ): ScenarioStatus {
    if (!usable) return 'INSUFFICIENT_EVIDENCE';
    const risk = request.riskIntelligence;
    if (risk?.status === 'BLOCKED')
      return family === 'ADVERSE_SHOCK' ? 'ACTIVE' : 'INVALIDATED';
    if (family === 'ADVERSE_SHOCK')
      return this.severe(risk?.status) ? 'ACTIVE' : 'CONDITIONAL';
    if (family === 'UPSIDE') {
      return risk && this.severe(risk.status)
        ? 'CONDITIONAL'
        : request.evidenceFusion?.assessment === 'BULLISH_LEAN'
          ? 'ACTIVE'
          : 'CONDITIONAL';
    }
    if (family === 'DOWNSIDE') {
      return request.evidenceFusion?.assessment === 'BEARISH_LEAN'
        ? 'ACTIVE'
        : 'CONDITIONAL';
    }
    return ['BALANCED', 'CONFLICTED'].includes(
      request.evidenceFusion?.assessment ?? '',
    )
      ? 'ACTIVE'
      : 'CONDITIONAL';
  }

  private triggers(
    family: ScenarioFamily,
    request: ScenarioIntelligenceRequest,
  ): string[] {
    const breakout = request.liquidityStructure?.breakoutCandidates;
    if (family === 'UPSIDE')
      return [
        breakout?.some((item) => item.direction === 'BULLISH' && item.confirmed)
          ? 'A bullish breakout candidate is confirmed by its Stage 14 rule.'
          : 'A bullish structure confirmation and supporting evidence must occur.',
      ];
    if (family === 'DOWNSIDE')
      return [
        breakout?.some((item) => item.direction === 'BEARISH' && item.confirmed)
          ? 'A bearish breakout candidate is confirmed by its Stage 14 rule.'
          : 'A bearish structure confirmation and supporting evidence must occur.',
      ];
    if (family === 'RANGE_BOUND')
      return [
        'No confirmed structural breakout occurs while evidence remains mixed or balanced.',
      ];
    return [
      'A severe Stage 16 risk update, material liquidity deterioration, or verified adverse event occurs.',
    ];
  }

  private invalidations(
    family: ScenarioFamily,
    request: ScenarioIntelligenceRequest,
  ): string[] {
    if (family === 'UPSIDE')
      return [
        'A confirmed bearish structural failure, or a Stage 16 hard-risk block, invalidates the upside thesis.',
      ];
    if (family === 'DOWNSIDE')
      return [
        'A confirmed bullish structural recovery that contradicts the bearish trigger invalidates the downside thesis.',
      ];
    if (family === 'RANGE_BOUND')
      return [
        'A confirmed structural break from the current range invalidates the range-bound scenario.',
      ];
    return [
      'The stress case is retired only after its risk trigger is no longer current in a newer Stage 16 update.',
    ];
  }

  private references(
    evidence: readonly FusedEvidenceItem[],
    direction?: 'BULLISH' | 'BEARISH',
  ): ScenarioEvidenceReference[] {
    return evidence
      .filter((item) => !direction || item.signal.direction === direction)
      .map((item) =>
        Object.freeze({
          evidenceId: item.signal.id,
          sourceFamily: item.sourceFamily,
          sourceReference: item.sourceReference,
        }),
      );
  }

  private eligibleEvidence(
    request: ScenarioIntelligenceRequest,
    cutoff: number,
  ): {
    eligible: FusedEvidenceItem[];
    excluded: { evidenceId: string; reason: string }[];
  } {
    const eligible: FusedEvidenceItem[] = [];
    const excluded: { evidenceId: string; reason: string }[] = [];
    for (const item of request.evidenceFusion?.evidence ?? []) {
      const availableAt = this.timestamp(item.availableAt);
      if (availableAt === null || availableAt > cutoff)
        excluded.push({
          evidenceId: item.signal.id,
          reason:
            availableAt === null
              ? 'Evidence has an invalid availability timestamp.'
              : 'Evidence is later than the declared scenario cutoff.',
        });
      else eligible.push(item);
    }
    return { eligible, excluded };
  }

  private availability(
    request: ScenarioIntelligenceRequest,
    usable: boolean,
  ): ScenarioAvailability {
    if (!usable) return 'UNAVAILABLE';
    return request.riskIntelligence?.unknownFactors.length ||
      request.evidenceFusion?.status !== 'SUCCESS'
      ? 'PARTIAL'
      : 'AVAILABLE';
  }

  private limitations(
    request: ScenarioIntelligenceRequest,
    usable: boolean,
  ): string[] {
    return [
      ...(request.evidenceFusion?.limitations ?? []),
      ...(request.historicalSimilarity?.warnings ?? []),
      ...(request.knowledgeContext?.limitations ?? []),
      ...(usable
        ? []
        : [
            'Current scenario context is unavailable because no eligible fused evidence was supplied.',
          ]),
      'Historical similarity is contextual evidence, not proof that an outcome will repeat.',
    ];
  }

  private unavailable(
    request: ScenarioIntelligenceRequest,
    mode: ScenarioGenerationMode,
    reason: string,
  ): ScenarioIntelligenceResult {
    return Object.freeze({
      version: METHODOLOGY_VERSION,
      scenarioSetId: `${request.requestId}:scenario-set:${mode}`,
      requestId: request.requestId,
      instrumentId: this.instrumentId(request),
      asOf: request.asOf,
      mode,
      horizon: request.horizon ?? 'SHORT_TERM',
      availability: 'UNAVAILABLE',
      scenarios: Object.freeze([]),
      excludedEvidence: Object.freeze([]),
      warnings: Object.freeze([reason]),
      limitations: Object.freeze([reason]),
      methodologyVersion: METHODOLOGY_VERSION,
      superseded: false,
      supersededByEventId: null,
      provenance: Object.freeze([`request:${request.requestId}`]),
    });
  }

  private instrumentId(request: ScenarioIntelligenceRequest): string {
    return `${request.instrument.exchange}:${request.instrument.symbol}`;
  }

  private timestamp(value: string): number | null {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private severe(status: RiskAssessmentStatus | undefined): boolean {
    return status === 'SEVERE';
  }
}
