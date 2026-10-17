import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Matches,
} from 'class-validator';
import { AUTOMATION_ACTION_TYPES } from '../automation.types';
import type { AutomationActionType } from '../automation.types';

export class CreateAutomationTaskDto {
  @IsIn(AUTOMATION_ACTION_TYPES)
  actionType: AutomationActionType;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  summary: string;

  @IsOptional()
  @IsObject()
  parameters?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  targetDeviceUeid?: string;

  // One-time scheduling: ISO 8601 date-time string
  @IsOptional()
  @IsString()
  scheduledAt?: string;

  // Recurring: cron expression (e.g. "0 9 * * 1-5")
  @IsOptional()
  @IsBoolean()
  recurring?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^(\S+ ){4}\S+$/, { message: 'cronExpr must be a valid 5-field cron expression.' })
  cronExpr?: string;
}
