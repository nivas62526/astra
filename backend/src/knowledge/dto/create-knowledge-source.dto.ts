import {
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Prisma } from '../../generated/prisma/client';

export const KNOWLEDGE_SOURCE_TYPES = [
  'FILE',
  'WEB',
  'RESEARCH',
  'MARKET',
  'USER',
  'SYSTEM',
] as const;

export class CreateKnowledgeSourceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(250)
  name: string;

  @IsEnum(KNOWLEDGE_SOURCE_TYPES)
  type: (typeof KNOWLEDGE_SOURCE_TYPES)[number];

  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(2000)
  uri?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  description?: string;

  @IsOptional()
  @IsObject()
  metadata?: Prisma.InputJsonObject;
}
