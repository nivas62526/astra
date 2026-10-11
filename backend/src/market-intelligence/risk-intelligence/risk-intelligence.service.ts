import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';

import type {
  RiskAssessmentStatus,
  RiskFactor,
  RiskFactorLevel,
  RiskIntelligenceRequest,
  RiskStateUpdate,
} from './risk-intelligence.types';

interface StoredState {
  readonly eventTime: number;
  readonly sequence: number;
  readonly update: RiskStateUpdate;
}

const AFFECTED: Readonly<
  Record<
    RiskIntelligenceRequest['event']['kind'],
    readonly RiskFactor['factorId'][]
  >
> = {
  PRICE_CANDLE: ['VOLATILITY', 'STRUCTURE'],
  LIQUIDITY: ['LIQUIDITY'],
  DATA_QUALITY: ['DATA_QUALITY'],
  EVENT: ['EVENT'],
  STRUCTURE: ['STRUCTURE'],
  EVIDENCE: ['EVIDENCE_CONFLICT', 'HISTORICAL'],
  FULL_REASSESSMENT: [
    'VOLATILITY',
    'LIQUIDITY',
    'DATA_QUALITY',
    'EVIDENCE_CONFLICT',
    'STRUCTURE',
    'HISTORICAL',
    'EVENT',
  ],
};
const MAX_IN_MEMORY_RISK_SCOPES = 10_000;
const MAX_IN_MEMORY_EVENT_RESULTS = 10_000;

@Injectable()
export class RiskIntelligenceService {
  private readonly states = new Map<string, StoredState>();
  private readonly events = new Map<string, RiskStateUpdate>();

  assess(request: RiskIntelligenceRequest): RiskStateUpdate {
    return this.process(
      { ...request, event: { ...request.event, kind: 'FULL_REASSESSMENT' } },
      'FULL',
    );
  }

  processFast(request: RiskIntelligenceRequest): RiskStateUpdate {
    return this.process(request, 'FAST_PARTIAL');
  }

  private process(
    request: RiskIntelligenceRequest,
    completeness: RiskStateUpdate['completeness'],
  ): RiskStateUpdate {
    const started = Date.now();
    const eventTime = Date.parse(request.event.eventTime);
    const instrumentId = this.instrumentId(request.instrument);
    const eventKey = `${instrumentId}:${request.event.eventId}`;
    const existingEvent = this.events.get(eventKey);
    if (existingEvent) return existingEvent;
    if (
      !Number.isFinite(eventTime) ||
      !Number.isFinite(Date.parse(request.asOf))
    ) {
      return this.storeInvalid(
        request,
        instrumentId,
        started,
        'Invalid eventTime or asOf timestamp.',
      );
    }
    const current = this.states.get(instrumentId);
    const sequence = request.event.sequence ?? 0;
    if (
      current &&
      (eventTime < current.eventTime ||
        (eventTime === current.eventTime && sequence < current.sequence))
    ) {
      return this.stale(request, instrumentId, started, current.update);
    }
    const affected = new Set(AFFECTED[request.event.kind]);
    const calculated = this.calculate(request);
    const factors =
      current && completeness === 'FAST_PARTIAL'
        ? current.update.factors.map((factor) =>
            affected.has(factor.factorId)
              ? calculated.find((item) => item.factorId === factor.factorId)!
              : factor,
          )
        : calculated;
    const hardRiskFlags = this.hardFlags(request, factors);
    const blockingReasons = hardRiskFlags.filter((flag) =>
      flag.startsWith('BLOCK:'),
    );
    const unknownFactors = factors
      .filter((factor) => factor.level === 'UNKNOWN')
      .map((factor) => factor.factorId);
    const status = this.status(factors, hardRiskFlags, blockingReasons);
    const previous = current?.update.factors ?? [];
    const changedFactors = factors.map((factor) =>
      this.change(
        factor,
        previous.find((item) => item.factorId === factor.factorId),
      ),
    );
    const effectiveCompleteness =
      completeness === 'FULL' && unknownFactors.length === 0
        ? 'FULL'
        : unknownFactors.length
          ? 'DEGRADED'
          : completeness;
    const update: RiskStateUpdate = {
      version: 'RIE-2.0',
      assessmentId: `risk-${randomUUID()}`,
      requestId: request.requestId,
      instrumentId,
      eventId: request.event.eventId,
      eventTime: request.event.eventTime,
      assessedAt: new Date().toISOString(),
      asOf: request.asOf,
      inputVersion: (current?.update.inputVersion ?? 0) + 1,
      assessmentVersion: (current?.update.assessmentVersion ?? 0) + 1,
      methodologyVersion: 'RIE-2.0',
      policyVersion: 'RIE-POLICY-1.0',
      completeness: effectiveCompleteness,
      status,
      overallLevel: this.overall(factors, status),
      factors,
      changedFactors,
      hardRiskFlags,
      blockingReasons,
      pendingFactors:
        completeness === 'FAST_PARTIAL' ? ['DEEP_REASSESSMENT'] : [],
      unknownFactors,
      scenarioConstraints: this.constraints(status, factors),
      calculationLatencyMs: Date.now() - started,
      provenance: factors.flatMap((factor) => factor.sourceReferences).sort(),
    };
    this.remember(
      this.states,
      instrumentId,
      { eventTime, sequence, update },
      MAX_IN_MEMORY_RISK_SCOPES,
    );
    this.remember(this.events, eventKey, update, MAX_IN_MEMORY_EVENT_RESULTS);
    return update;
  }

  private calculate(request: RiskIntelligenceRequest): RiskFactor[] {
    const technical = request.technical;
    const liquidity = request.liquidityStructure;
    const fusion = request.evidenceFusion;
    const volatility = technical
      ? this.factor(
          'VOLATILITY',
          technical.volatility.zone === 'HIGH'
            ? 'SEVERE'
            : technical.volatility.zone === 'NORMAL'
              ? 'NORMAL'
              : technical.volatility.zone === 'LOW'
                ? 'NORMAL'
                : 'UNKNOWN',
          technical.volatility.zone === 'HIGH' ? 0.8 : 0.1,
          ['TECHNICAL_VOLATILITY'],
          [`technical:${technical.analyzedAt}`],
          `Volatility zone: ${technical.volatility.zone ?? 'unavailable'}.`,
        )
      : this.unknown('VOLATILITY', 'Technical volatility is unavailable.');
    const lowLiquidity =
      liquidity?.limitations.some((item) =>
        /low liquidity|illiquid/i.test(item),
      ) ?? false;
    const liquidityFactor = liquidity
      ? this.factor(
          'LIQUIDITY',
          lowLiquidity ? 'ELEVATED' : 'NORMAL',
          lowLiquidity ? 0.6 : 0.1,
          ['LIQUIDITY_STRUCTURE'],
          ['liquidity-structure'],
          lowLiquidity
            ? 'Liquidity limitation was reported.'
            : 'No supported low-liquidity condition was reported.',
        )
      : this.unknown(
          'LIQUIDITY',
          'Liquidity/structure analysis is unavailable.',
        );
    const data = !request.dataQuality
      ? this.unknown('DATA_QUALITY', 'Data-quality result is unavailable.')
      : !request.dataQuality.valid
        ? this.factor(
            'DATA_QUALITY',
            'SEVERE',
            1,
            ['DATA_QUALITY'],
            request.dataQuality.issues.map((item) => item.code),
            'Upstream data quality is invalid.',
          )
        : this.factor(
            'DATA_QUALITY',
            'NORMAL',
            0.05,
            ['DATA_QUALITY'],
            ['data-quality:valid'],
            'Upstream data quality is valid.',
          );
    const conflict = fusion
      ? this.factor(
          'EVIDENCE_CONFLICT',
          fusion.assessment === 'CONFLICTED'
            ? 'ELEVATED'
            : fusion.assessment === 'INSUFFICIENT_EVIDENCE'
              ? 'UNKNOWN'
              : 'NORMAL',
          fusion.assessment === 'CONFLICTED' ? 0.65 : 0.1,
          ['EVIDENCE_FUSION'],
          fusion.provenance.sourceReferences,
          `Evidence fusion assessment: ${fusion.assessment}.`,
        )
      : this.unknown('EVIDENCE_CONFLICT', 'Evidence fusion is unavailable.');
    const structural = liquidity
      ? this.factor(
          'STRUCTURE',
          liquidity.structureEvents.some(
            (item) => item.type === 'CHOCH' || item.type === 'WICK_CROSS',
          )
            ? 'ELEVATED'
            : 'NORMAL',
          liquidity.structureEvents.length ? 0.5 : 0.1,
          ['LIQUIDITY_STRUCTURE'],
          liquidity.structureEvents.map((item) => item.id),
          liquidity.structureEvents.length
            ? 'Structural hazard event(s) detected.'
            : 'No structural hazard event detected.',
        )
      : this.unknown(
          'STRUCTURE',
          'Liquidity/structure analysis is unavailable.',
        );
    const historical = request.historicalSimilarity
      ? this.factor(
          'HISTORICAL',
          request.historicalSimilarity.availability === 'UNAVAILABLE'
            ? 'UNKNOWN'
            : 'NORMAL',
          request.historicalSimilarity.availability === 'AVAILABLE' ? 0.1 : 0.4,
          ['HISTORICAL_SIMILARITY'],
          request.historicalSimilarity.matches.map(
            (item) => item.sourceRecordId,
          ),
          `Historical similarity availability: ${request.historicalSimilarity.availability}.`,
        )
      : this.unknown('HISTORICAL', 'Historical similarity is unavailable.');
    const event =
      request.event.kind === 'EVENT' && request.event.verified
        ? this.factor(
            'EVENT',
            'ELEVATED',
            0.65,
            ['RISK_EVENT'],
            [request.event.eventId],
            request.event.reason,
          )
        : this.factor(
            'EVENT',
            'NORMAL',
            0,
            ['RISK_EVENT'],
            [request.event.eventId],
            'No verified external event risk was supplied.',
          );
    return [
      volatility,
      liquidityFactor,
      data,
      conflict,
      structural,
      historical,
      event,
    ];
  }

  private hardFlags(
    request: RiskIntelligenceRequest,
    factors: readonly RiskFactor[],
  ): string[] {
    const flags: string[] = [];
    if (!request.dataQuality?.valid) flags.push('BLOCK:INVALID_DATA_QUALITY');
    if (
      factors.find((item) => item.factorId === 'VOLATILITY')?.level === 'SEVERE'
    )
      flags.push('SEVERE:HIGH_VOLATILITY');
    if (request.event.kind === 'EVENT' && request.event.verified)
      flags.push('SEVERE:VERIFIED_EVENT_RISK');
    return flags;
  }

  private status(
    factors: readonly RiskFactor[],
    flags: readonly string[],
    blocked: readonly string[],
  ): RiskAssessmentStatus {
    if (blocked.length) return 'BLOCKED';
    if (
      flags.some((item) => item.startsWith('SEVERE:')) ||
      factors.some((item) => item.level === 'SEVERE')
    )
      return 'SEVERE';
    if (factors.some((item) => item.level === 'UNKNOWN'))
      return 'INSUFFICIENT_DATA';
    if (factors.some((item) => item.level === 'ELEVATED')) return 'ELEVATED';
    return 'ACCEPTABLE_WITHIN_POLICY';
  }

  private overall(
    factors: readonly RiskFactor[],
    status: RiskAssessmentStatus,
  ): RiskStateUpdate['overallLevel'] {
    if (status === 'BLOCKED' || status === 'INSUFFICIENT_DATA')
      return 'UNKNOWN';
    if (status === 'SEVERE') return 'EXTREME';
    if (status === 'ELEVATED') return 'HIGH';
    return factors.some((item) => item.level === 'ELEVATED')
      ? 'MODERATE'
      : 'LOW';
  }

  private change(
    factor: RiskFactor,
    previous: RiskFactor | undefined,
  ): RiskStateUpdate['changedFactors'][number] {
    const previousLevel = previous?.level ?? null;
    const type =
      factor.level === 'UNKNOWN'
        ? 'RISK_BECAME_UNKNOWN'
        : previousLevel === null && factor.level !== 'NORMAL'
          ? 'NEW_RISK'
          : previousLevel === 'SEVERE' && factor.level !== 'SEVERE'
            ? 'RISK_RECOVERED'
            : this.rank(factor.level) > this.rank(previousLevel ?? 'NORMAL')
              ? 'RISK_ESCALATED'
              : 'RISK_PERSISTING';
    return {
      factorId: factor.factorId,
      previousLevel,
      currentLevel: factor.level,
      changeType: type,
      reason: factor.reason,
      sourceReferences: factor.sourceReferences,
    };
  }

  private constraints(
    status: RiskAssessmentStatus,
    factors: readonly RiskFactor[],
  ): string[] {
    const constraints: string[] = [];
    if (status === 'BLOCKED')
      constraints.push(
        'Do not produce scenario constraints from invalid critical data.',
      );
    if (status === 'SEVERE')
      constraints.push(
        'Treat severe risk flags as mandatory scenario constraints.',
      );
    if (factors.some((item) => item.level === 'UNKNOWN'))
      constraints.push(
        'Preserve unknown risk factors in downstream scenario analysis.',
      );
    return constraints;
  }

  private factor(
    factorId: RiskFactor['factorId'],
    level: RiskFactorLevel,
    score: number | null,
    dependencyKeys: readonly string[],
    sourceReferences: readonly string[],
    reason: string,
  ): RiskFactor {
    return { factorId, level, score, dependencyKeys, sourceReferences, reason };
  }
  private unknown(
    factorId: RiskFactor['factorId'],
    reason: string,
  ): RiskFactor {
    return this.factor(factorId, 'UNKNOWN', null, [], [], reason);
  }
  private rank(level: RiskFactorLevel): number {
    return { NORMAL: 0, ELEVATED: 1, SEVERE: 2, UNKNOWN: 3 }[level];
  }
  private instrumentId(
    instrument: RiskIntelligenceRequest['instrument'],
  ): string {
    return `${instrument.exchange}:${instrument.symbol}:${instrument.assetType}`;
  }

  private stale(
    request: RiskIntelligenceRequest,
    instrumentId: string,
    started: number,
    current: RiskStateUpdate,
  ): RiskStateUpdate {
    const update: RiskStateUpdate = {
      ...current,
      assessmentId: `risk-stale-${createHash('sha256').update(request.event.eventId).digest('hex').slice(0, 12)}`,
      requestId: request.requestId,
      eventId: request.event.eventId,
      eventTime: request.event.eventTime,
      assessedAt: new Date().toISOString(),
      completeness: 'DEGRADED',
      calculationLatencyMs: Date.now() - started,
      blockingReasons: [
        ...current.blockingReasons,
        'Out-of-order event was rejected; newer assessment remains authoritative.',
      ],
      provenance: [
        ...current.provenance,
        `stale-event:${request.event.eventId}`,
      ],
    };
    this.remember(
      this.events,
      `${instrumentId}:${request.event.eventId}`,
      update,
      MAX_IN_MEMORY_EVENT_RESULTS,
    );
    return update;
  }

  private storeInvalid(
    request: RiskIntelligenceRequest,
    instrumentId: string,
    started: number,
    reason: string,
  ): RiskStateUpdate {
    const update: RiskStateUpdate = {
      version: 'RIE-2.0',
      assessmentId: `risk-${randomUUID()}`,
      requestId: request.requestId,
      instrumentId,
      eventId: request.event.eventId,
      eventTime: request.event.eventTime,
      assessedAt: new Date().toISOString(),
      asOf: request.asOf,
      inputVersion: 0,
      assessmentVersion: 0,
      methodologyVersion: 'RIE-2.0',
      policyVersion: 'RIE-POLICY-1.0',
      completeness: 'DEGRADED',
      status: 'BLOCKED',
      overallLevel: 'UNKNOWN',
      factors: [],
      changedFactors: [],
      hardRiskFlags: ['BLOCK:INVALID_EVENT_TIME'],
      blockingReasons: [reason],
      pendingFactors: [],
      unknownFactors: [],
      scenarioConstraints: [
        'Do not produce scenario constraints from invalid critical data.',
      ],
      calculationLatencyMs: Date.now() - started,
      provenance: [],
    };
    this.remember(
      this.events,
      `${instrumentId}:${request.event.eventId}`,
      update,
      MAX_IN_MEMORY_EVENT_RESULTS,
    );
    return update;
  }

  private remember<T>(
    map: Map<string, T>,
    key: string,
    value: T,
    limit: number,
  ): void {
    map.set(key, value);
    while (map.size > limit) {
      const oldest = map.keys().next().value as string | undefined;
      if (oldest === undefined) return;
      map.delete(oldest);
    }
  }
}
