import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const MARKET_ASSET_TYPES = [
  'EQUITY',
  'INDEX',
  'ETF',
  'FUTURE',
  'OPTION',
  'CURRENCY',
  'COMMODITY',
  'CRYPTO',
] as const;

export const MARKET_INTERVALS = [
  '1M',
  '5M',
  '15M',
  '30M',
  '1H',
  '1D',
  '1W',
] as const;

export class MarketSnapshotQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  symbol?: string = 'NIFTY';

  @IsOptional()
  @IsIn(['NSE', 'BSE'])
  exchange?: 'NSE' | 'BSE' = 'NSE';

  @IsOptional()
  @IsIn(MARKET_ASSET_TYPES)
  assetType?: (typeof MARKET_ASSET_TYPES)[number] = 'INDEX';

  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency?: string = 'INR';

  @IsOptional()
  @IsIn(MARKET_INTERVALS)
  interval?: (typeof MARKET_INTERVALS)[number] = '1D';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(500)
  limit?: number = 120;
}
