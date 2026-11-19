import {
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const PROPOSAL_SIDES = ['LONG', 'SHORT'] as const;
export const PROPOSAL_INTERVALS = [
  '1M',
  '5M',
  '15M',
  '30M',
  '1H',
  '1D',
  '1W',
] as const;

export class CreateTradeProposalDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  symbol: string;

  @IsIn(['NSE', 'BSE'])
  exchange: 'NSE' | 'BSE';

  @IsString()
  @MinLength(1)
  @MaxLength(30)
  assetType: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  currency: string;

  @IsIn(PROPOSAL_INTERVALS)
  interval: (typeof PROPOSAL_INTERVALS)[number];

  @IsIn(PROPOSAL_SIDES)
  side: (typeof PROPOSAL_SIDES)[number];

  @IsNumber()
  @Min(0.01)
  entryPrice: number;

  @IsNumber()
  @Min(0.01)
  stopPrice: number;

  @IsNumber()
  @Min(0.01)
  targetPrice: number;

  @IsInt()
  @Min(1)
  @Max(10_000)
  quantity: number;

  @IsString()
  @MinLength(10)
  @MaxLength(4_000)
  rationale: string;

  @IsNumber()
  @Min(0)
  @Max(1)
  confidence: number;

  @IsISO8601()
  sourceSnapshotAt: string;

  @IsOptional()
  @IsIn(['PAPER', 'LIVE'])
  executionMode?: 'PAPER' | 'LIVE';
}
