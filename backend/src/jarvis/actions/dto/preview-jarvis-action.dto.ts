import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { JARVIS_ACTION_TYPES } from '../jarvis-action.types';
import type { JarvisActionType } from '../jarvis-action.types';

export class PreviewJarvisActionDto {
  @IsIn(JARVIS_ACTION_TYPES)
  type: JarvisActionType;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  summary: string;

  @IsOptional()
  @IsObject()
  parameters?: Record<string, unknown>;
}
