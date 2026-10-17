import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { JARVIS_CLIENTS } from '../contracts/jarvis-turn.types';
import type { JarvisClient } from '../contracts/jarvis-turn.types';

export class SubmitJarvisTurnDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(250)
  conversationUeid?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(250)
  conversationTitle?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  message: string;

  @IsIn(JARVIS_CLIENTS)
  client: JarvisClient;
}
