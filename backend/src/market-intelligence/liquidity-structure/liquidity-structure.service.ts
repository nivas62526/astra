import { Injectable } from '@nestjs/common';

import { TechnicalIntelligenceService } from '../technical/orchestration/technical-intelligence.service';
import { BreakoutSweepService } from './algorithms/breakout-sweep.service';
import { LiquidityZoneService } from './algorithms/liquidity-zone.service';
import { StructureEventService } from './algorithms/structure-event.service';
import { SwingStructureService } from './algorithms/swing-structure.service';
import {
  DEFAULT_LIQUIDITY_STRUCTURE_CONFIGURATION,
  LIQUIDITY_STRUCTURE_ALGORITHM_VERSION,
} from './liquidity-structure.constants';
import type {
  LiquidityStructureBias,
  LiquidityStructureConfiguration,
  LiquidityStructureRequest,
  LiquidityStructureResult,
  LiquidityStructureSwing,
} from './liquidity-structure.types';

@Injectable()
export class LiquidityStructureService {
  constructor(
    private readonly technicalIntelligence: TechnicalIntelligenceService,
    private readonly swings: SwingStructureService,
    private readonly structureEvents: StructureEventService,
    private readonly zones: LiquidityZoneService,
    private readonly breakoutsAndSweeps: BreakoutSweepService,
  ) {}

  analyze(request: LiquidityStructureRequest): LiquidityStructureResult {
    let configuration: Required<LiquidityStructureConfiguration>;
    try {
      configuration = this.configuration(request.configuration);
    } catch (error) {
      return this.failed(
        request,
        error instanceof Error
          ? error.message
          : 'Liquidity/structure configuration is invalid.',
      );
    }
    const cutoff = this.resolveCutoff(request);
    if (cutoff === null)
      return this.failed(
        request,
        'A valid asOf cutoff or candle timestamp is required.',
      );
    const candles = request.snapshot.candles.filter(
      (candle) => Date.parse(candle.timestamp) <= cutoff,
    );
    const snapshot = { ...request.snapshot, candles };
    const invalid = this.validate(snapshot, request.dataQuality);
    if (invalid) return this.failed(request, invalid, cutoff);

    // A historical cutoff cannot reuse technical output produced with later
    // candles. Re-run the existing technical coordinator on the truncated view.
    const latestInputTime = Date.parse(
      request.snapshot.candles.at(-1)!.timestamp,
    );
    const technical =
      cutoff === latestInputTime
        ? request.technicalIntelligence
        : this.technicalIntelligence.analyze(snapshot);
    const fibonacci = cutoff === latestInputTime ? request.fibonacci : null;
    const swingPoints = this.swings.analyze(snapshot, configuration);
    const bias = this.bias(swingPoints);
    const structureEvents = this.structureEvents.detect(
      snapshot,
      swingPoints,
      bias,
      configuration.closeBufferPercentage,
    );
    const relativeVolume = technical.volume.relativeVolume.value;
    const zones = this.zones.zones(
      technical.supportResistance.zones,
      fibonacci,
      snapshot.candles.at(-1)!.close,
      relativeVolume,
      configuration.equalityTolerancePercentage,
    );
    const potentialLiquidityAreas = this.zones.equalAreas(
      swingPoints,
      request.tickSize,
      configuration.equalityTolerancePercentage,
    );
    const candidates = this.breakoutsAndSweeps.analyze(
      snapshot,
      technical.supportResistance.levels,
      configuration.closeBufferPercentage,
      relativeVolume,
    );
    const limitations = this.limitations(
      request,
      cutoff,
      technical,
      fibonacci,
      swingPoints,
    );
    const references = swingPoints
      .filter((swing) => swing.state === 'CONFIRMED')
      .map((swing) => swing.id);

    return {
      version: LIQUIDITY_STRUCTURE_ALGORITHM_VERSION,
      analyzedAt: new Date().toISOString(),
      status: limitations.length ? 'DEGRADED' : 'SUCCESS',
      structureSummary: {
        bias,
        explanation: `${bias} structure derived from ${references.length} confirmed swing(s); tail candidates remain provisional.`,
        references,
      },
      swingPoints,
      structureEvents,
      zones,
      potentialLiquidityAreas,
      breakoutCandidates: candidates.breakouts,
      sweepCandidates: candidates.sweeps,
      evidence: [
        {
          id: 'technical-market-structure',
          source: 'TECHNICAL_STRUCTURE',
          timestamp: snapshot.candles.at(-1)!.timestamp,
          summary: `Existing technical market-structure bias: ${technical.marketStructure.bias}.`,
          sharedDependency: 'NORMALIZED_CANDLES',
        },
        {
          id: 'technical-support-resistance',
          source: 'SUPPORT_RESISTANCE',
          timestamp: snapshot.candles.at(-1)!.timestamp,
          summary: `Reused ${technical.supportResistance.zones.length} support/resistance zone(s).`,
          sharedDependency: 'NORMALIZED_CANDLES',
        },
        ...(fibonacci
          ? [
              {
                id: 'fibonacci-context',
                source: 'FIBONACCI' as const,
                timestamp: snapshot.candles.at(-1)!.timestamp,
                summary: `Reused ${fibonacci.zones.zones.length} existing Fibonacci zone(s).`,
                sharedDependency: 'NORMALIZED_CANDLES' as const,
              },
            ]
          : []),
      ],
      limitations,
      provenance: {
        requestId: request.requestId,
        instrument: request.snapshot.instrument,
        interval: request.snapshot.interval,
        asOf: new Date(cutoff).toISOString(),
        source: request.snapshot.source,
        algorithmVersion: LIQUIDITY_STRUCTURE_ALGORITHM_VERSION,
      },
    };
  }

  private configuration(
    input: LiquidityStructureConfiguration | undefined,
  ): Required<LiquidityStructureConfiguration> {
    const configuration = {
      ...DEFAULT_LIQUIDITY_STRUCTURE_CONFIGURATION,
      ...input,
    };
    if (
      !Number.isInteger(configuration.leftBars) ||
      !Number.isInteger(configuration.rightBars) ||
      configuration.leftBars < 1 ||
      configuration.rightBars < 1 ||
      !Number.isFinite(configuration.equalityTolerancePercentage) ||
      configuration.equalityTolerancePercentage <= 0 ||
      !Number.isFinite(configuration.closeBufferPercentage) ||
      configuration.closeBufferPercentage < 0
    ) {
      throw new Error('Liquidity/structure configuration is invalid.');
    }
    return configuration;
  }

  private resolveCutoff(request: LiquidityStructureRequest): number | null {
    const candidate =
      request.asOf ?? request.snapshot.candles.at(-1)?.timestamp;
    const timestamp = candidate ? Date.parse(candidate) : NaN;
    return Number.isFinite(timestamp) ? timestamp : null;
  }

  private validate(
    snapshot: LiquidityStructureRequest['snapshot'],
    dataQuality: LiquidityStructureRequest['dataQuality'],
  ): string | null {
    if (dataQuality && !dataQuality.valid)
      return 'Upstream data quality is invalid; liquidity/structure analysis was not performed.';
    if (!snapshot.candles.length)
      return 'No valid candles are available at the requested asOf cutoff.';
    const seen = new Set<string>();
    for (const candle of snapshot.candles) {
      if (
        !Number.isFinite(Date.parse(candle.timestamp)) ||
        seen.has(candle.timestamp) ||
        ![
          candle.open,
          candle.high,
          candle.low,
          candle.close,
          candle.volume,
        ].every(Number.isFinite) ||
        candle.open <= 0 ||
        candle.high < candle.low ||
        candle.high < candle.open ||
        candle.high < candle.close ||
        candle.low > candle.open ||
        candle.low > candle.close ||
        candle.volume < 0
      )
        return 'Candles contain invalid, duplicate, or malformed OHLCV data.';
      seen.add(candle.timestamp);
    }
    return null;
  }

  private bias(
    swings: readonly LiquidityStructureSwing[],
  ): LiquidityStructureBias {
    const confirmed = swings.filter((swing) => swing.state === 'CONFIRMED');
    const high = [...confirmed].filter((swing) => swing.type === 'HIGH').at(-1);
    const low = [...confirmed].filter((swing) => swing.type === 'LOW').at(-1);
    if (!high || !low) return 'RANGE';
    if (high.label === 'HH' && low.label === 'HL') return 'BULLISH';
    if (high.label === 'LH' && low.label === 'LL') return 'BEARISH';
    return 'MIXED';
  }

  private limitations(
    request: LiquidityStructureRequest,
    cutoff: number,
    technical: LiquidityStructureRequest['technicalIntelligence'],
    fibonacci:
      NonNullable<LiquidityStructureRequest['fibonacci']> | null | undefined,
    swings: readonly LiquidityStructureSwing[],
  ): string[] {
    const limitations = [
      'Order-book, bid/ask, and open-interest data were not supplied; no order-book liquidity conclusion was made.',
    ];
    if (!request.tickSize)
      limitations.push(
        'Tick size was not supplied; equal-level tolerance uses the documented percentage fallback.',
      );
    if (technical.volume.relativeVolume.value === null)
      limitations.push('Relative-volume confirmation is unavailable.');
    if (
      !request.historicalSimilarity ||
      request.historicalSimilarity.availability === 'UNAVAILABLE'
    )
      limitations.push(
        'Historical similarity is unavailable; candle-based structure analysis continued independently.',
      );
    if (!fibonacci)
      limitations.push(
        'Fibonacci confluence is unavailable for this analysis.',
      );
    if (swings.some((swing) => swing.state === 'UNCONFIRMED'))
      limitations.push(
        'Tail swing candidates are unconfirmed because their right-side confirmation candles are not yet available.',
      );
    return limitations;
  }

  private failed(
    request: LiquidityStructureRequest,
    limitation: string,
    cutoff: number | null = null,
  ): LiquidityStructureResult {
    return {
      version: LIQUIDITY_STRUCTURE_ALGORITHM_VERSION,
      analyzedAt: new Date().toISOString(),
      status: 'FAILED',
      structureSummary: {
        bias: 'RANGE',
        explanation: limitation,
        references: [],
      },
      swingPoints: [],
      structureEvents: [],
      zones: [],
      potentialLiquidityAreas: [],
      breakoutCandidates: [],
      sweepCandidates: [],
      evidence: [],
      limitations: [limitation],
      provenance: {
        requestId: request.requestId,
        instrument: request.snapshot.instrument,
        interval: request.snapshot.interval,
        asOf: cutoff === null ? null : new Date(cutoff).toISOString(),
        source: request.snapshot.source,
        algorithmVersion: LIQUIDITY_STRUCTURE_ALGORITHM_VERSION,
      },
    };
  }
}
