import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';

import { AuditService } from '../../audit/audit.service';
import { UeidService } from '../../common/ueid/ueid.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { EventBusService } from '../../events/event-bus.service';
import { MarketDataAdapterRegistry } from '../adapters/market-data-adapter.registry';
import { MarketDataQualityService } from '../data-quality/data-quality.service';
import {
  MarketAssetType,
  MarketCandle,
  MarketDataInterval,
} from '../domain/market.types';
import { MarketDataNormalizationService } from '../normalization/market-normalization.service';
import { CreateTradeProposalDto } from './dto/create-trade-proposal.dto';
import { TradeRiskService } from './trade-risk.service';

@Injectable()
export class TradeProposalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: MarketDataAdapterRegistry,
    private readonly normalization: MarketDataNormalizationService,
    private readonly dataQuality: MarketDataQualityService,
    private readonly risk: TradeRiskService,
    private readonly ueidService: UeidService,
    private readonly auditService: AuditService,
    private readonly eventBus: EventBusService,
  ) {}

  async create(actorUeid: string, input: CreateTradeProposalDto) {
    const instrument = {
      symbol: input.symbol.trim().toUpperCase(),
      exchange: input.exchange,
      assetType: input.assetType as MarketAssetType,
      currency: input.currency.trim().toUpperCase(),
    };

    let snapshot;
    try {
      snapshot = this.normalization.normalize(
        await this.registry.getMarketSnapshot({
          instrument,
          interval: input.interval as MarketDataInterval,
          limit: 60,
        }),
      );
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error
          ? error.message
          : 'No market data adapter supports this instrument.',
      );
    }

    const quality = this.dataQuality.validate(snapshot);
    const latestClose =
      snapshot.candles[snapshot.candles.length - 1]?.close ?? 0;
    const trendDirection = this.trendDirection(snapshot.candles);
    const dataAgeMinutes = Math.max(
      0,
      (Date.now() - Date.parse(input.sourceSnapshotAt)) / 60_000,
    );

    const duplicate = await this.prisma.tradeProposal.findFirst({
      where: {
        ownerUeid: actorUeid,
        instrumentSymbol: instrument.symbol,
        side: input.side,
        status: 'VALIDATED',
        createdAt: {
          gte: new Date(Date.now() - 10 * 60_000),
        },
      },
    });

    const executionMode = input.executionMode ?? 'PAPER';
    const decision = this.risk.evaluate(
      {
        side: input.side,
        entryPrice: input.entryPrice,
        stopPrice: input.stopPrice,
        targetPrice: input.targetPrice,
        quantity: input.quantity,
        confidence: input.confidence,
        executionMode,
      },
      {
        latestClose,
        trendDirection,
        dataQualityValid: quality.valid,
        dataQualityScore: quality.score,
        dataAgeMinutes: Number(dataAgeMinutes.toFixed(2)),
        marketOpen: this.risk.isMarketOpen(new Date()),
        duplicateExists: Boolean(duplicate),
      },
    );

    const proposal = await this.prisma.tradeProposal.create({
      data: {
        ueid: this.ueidService.generate('TPROP'),
        ownerUeid: actorUeid,
        instrumentSymbol: instrument.symbol,
        exchange: instrument.exchange,
        assetType: instrument.assetType,
        currency: instrument.currency,
        interval: input.interval,
        side: input.side,
        entryPrice: input.entryPrice,
        stopPrice: input.stopPrice,
        targetPrice: input.targetPrice,
        quantity: input.quantity,
        rationale: input.rationale,
        confidence: input.confidence,
        source: snapshot.source,
        sourceSnapshotAt: new Date(input.sourceSnapshotAt),
        status: decision.status,
        riskScore: decision.riskScore,
        riskLevel: decision.riskLevel,
        decisionReasons: {
          blockingReasons: decision.blockingReasons,
          warnings: decision.warnings,
        },
        validations: decision as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 30 * 60_000),
      },
    });

    await this.auditService.record({
      action:
        decision.status === 'VALIDATED'
          ? 'TRADE_PROPOSAL_VALIDATED'
          : 'TRADE_PROPOSAL_REJECTED',
      entityUeid: proposal.ueid,
      description: `Trade proposal ${decision.status.toLowerCase()} by the deterministic risk engine.`,
      metadata: {
        symbol: proposal.instrumentSymbol,
        side: proposal.side,
        riskScore: proposal.riskScore,
        riskLevel: proposal.riskLevel,
        executionMode,
        blockingReasons: decision.blockingReasons,
      },
    });
    await this.eventBus.publish('trade.proposal.decided', {
      proposalUeid: proposal.ueid,
      status: proposal.status,
      riskLevel: proposal.riskLevel,
    });

    return {
      proposal,
      decision,
      marketValidation: {
        source: snapshot.source,
        latestClose,
        trendDirection,
        dataQuality: quality,
        dataAgeMinutes: Number(dataAgeMinutes.toFixed(2)),
      },
      execution: {
        enabled: false,
        reason: decision.liveExecutionBlockedReason,
        broker: 'GROWW',
        ordersPlaced: 0,
      },
    };
  }

  async list(actorUeid: string) {
    return this.prisma.tradeProposal.findMany({
      where: { ownerUeid: actorUeid },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async findByUeid(actorUeid: string, proposalUeid: string) {
    const proposal = await this.prisma.tradeProposal.findFirst({
      where: {
        ueid: proposalUeid,
        ownerUeid: actorUeid,
      },
    });

    if (!proposal) {
      throw new NotFoundException('Trade proposal not found.');
    }

    return proposal;
  }

  getPolicy() {
    return this.risk.getPolicy();
  }

  private trendDirection(candles: MarketCandle[]): 'UP' | 'DOWN' | 'FLAT' {
    if (candles.length < 5) {
      return 'FLAT';
    }

    const window = candles.slice(-Math.min(20, candles.length));
    const average =
      window.reduce((sum, candle) => sum + candle.close, 0) / window.length;
    const latest = window[window.length - 1].close;
    const delta = latest === 0 ? 0 : (latest - average) / average;

    if (delta > 0.001) {
      return 'UP';
    }

    if (delta < -0.001) {
      return 'DOWN';
    }

    return 'FLAT';
  }
}
