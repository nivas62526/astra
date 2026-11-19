import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Version,
} from '@nestjs/common';
import { Body } from '@nestjs/common';

import { RequestActor } from '../../identity/decorators/request-actor.decorator';
import { RequirePermission } from '../../identity/require-permission.decorator';
import { MarketDataAdapterRegistry } from '../adapters/market-data-adapter.registry';
import { SYNTHETIC_PROVIDER_NAME } from '../adapters/synthetic-market-data.adapter';
import { MarketDataQualityService } from '../data-quality/data-quality.service';
import {
  MARKET_ASSET_TYPES,
  MARKET_INTERVALS,
  MarketSnapshotQueryDto,
} from './dto/market-snapshot-query.dto';
import { MarketDataNormalizationService } from '../normalization/market-normalization.service';
import { MarketIntelligenceOrchestrationService } from '../orchestration/market-intelligence-orchestration.service';
import { TradeProposalService } from '../trading/trade-proposal.service';
import { CreateTradeProposalDto } from '../trading/dto/create-trade-proposal.dto';

const SUPPORTED_INSTRUMENTS = [
  { symbol: 'NIFTY', exchange: 'NSE', assetType: 'INDEX', currency: 'INR' },
  { symbol: 'BANKNIFTY', exchange: 'NSE', assetType: 'INDEX', currency: 'INR' },
  { symbol: 'FINNIFTY', exchange: 'NSE', assetType: 'INDEX', currency: 'INR' },
  {
    symbol: 'MIDCPNIFTY',
    exchange: 'NSE',
    assetType: 'INDEX',
    currency: 'INR',
  },
  { symbol: 'SENSEX', exchange: 'BSE', assetType: 'INDEX', currency: 'INR' },
  { symbol: 'RELIANCE', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR' },
  { symbol: 'HDFCBANK', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR' },
  { symbol: 'INFY', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR' },
  { symbol: 'TCS', exchange: 'NSE', assetType: 'EQUITY', currency: 'INR' },
] as const;

@Controller('market')
export class MarketController {
  constructor(
    private readonly registry: MarketDataAdapterRegistry,
    private readonly normalization: MarketDataNormalizationService,
    private readonly dataQuality: MarketDataQualityService,
    private readonly orchestration: MarketIntelligenceOrchestrationService,
    private readonly proposals: TradeProposalService,
  ) {}

  @Get('instruments')
  @Version('1')
  @RequirePermission('market', 'READ')
  getInstruments() {
    return {
      dataSourceMode: 'SYNTHETIC_FIXTURE',
      liveFeedConfigured: false,
      provider: SYNTHETIC_PROVIDER_NAME,
      instruments: SUPPORTED_INSTRUMENTS,
      intervals: MARKET_INTERVALS,
      assetTypes: MARKET_ASSET_TYPES,
      limitation:
        'Quotes are deterministic synthetic fixtures. They are not live NSE/BSE market data.',
    };
  }

  @Get('feed-status')
  @Version('1')
  @RequirePermission('market', 'READ')
  getFeedStatus() {
    return {
      dataSourceMode: 'SYNTHETIC_FIXTURE',
      liveFeedConfigured: false,
      registeredProviders: this.registry.getRegisteredProviders(),
      provider: SYNTHETIC_PROVIDER_NAME,
      limitation:
        'No broker or exchange live feed is configured. Synthetic fixtures are used for deterministic validation only.',
    };
  }

  @Get('snapshot')
  @Version('1')
  @RequirePermission('market', 'READ')
  async getSnapshot(@Query() query: MarketSnapshotQueryDto) {
    const snapshot = this.normalization.normalize(
      await this.registry.getMarketSnapshot({
        instrument: {
          symbol: query.symbol!,
          exchange: query.exchange!,
          assetType: query.assetType!,
          currency: query.currency!,
        },
        interval: query.interval!,
        limit: query.limit,
      }),
    );

    return {
      snapshot,
      quality: this.dataQuality.validate(snapshot),
      dataSourceMode: 'SYNTHETIC_FIXTURE',
      liveFeedConfigured: false,
    };
  }

  @Post('analyze')
  @Version('1')
  @RequirePermission('market', 'READ')
  async analyze(@Body() body: MarketSnapshotQueryDto) {
    const result = await this.orchestration.execute({
      query: {
        instrument: {
          symbol: body.symbol!,
          exchange: body.exchange!,
          assetType: body.assetType!,
          currency: body.currency!,
        },
        interval: body.interval!,
        limit: body.limit,
      },
    });

    return {
      dataSourceMode: 'SYNTHETIC_FIXTURE',
      liveFeedConfigured: false,
      result,
    };
  }

  @Get('risk-policy')
  @Version('1')
  @RequirePermission('trade', 'READ')
  getRiskPolicy() {
    return this.proposals.getPolicy();
  }

  @Post('proposals')
  @Version('1')
  @RequirePermission('trade', 'WRITE')
  createProposal(
    @RequestActor() actorUeid: string,
    @Body() body: CreateTradeProposalDto,
  ) {
    return this.proposals.create(actorUeid, body);
  }

  @Get('proposals')
  @Version('1')
  @RequirePermission('trade', 'READ')
  listProposals(@RequestActor() actorUeid: string) {
    return this.proposals.list(actorUeid);
  }

  @Get('proposals/:ueid')
  @Version('1')
  @RequirePermission('trade', 'READ')
  getProposal(
    @RequestActor() actorUeid: string,
    @Param('ueid') proposalUeid: string,
  ) {
    return this.proposals.findByUeid(actorUeid, proposalUeid);
  }
}
