import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { JARVIS_CLIENTS } from '../../jarvis/contracts/jarvis-turn.types';
import type { JarvisClient } from '../../jarvis/contracts/jarvis-turn.types';

export class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  username: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password: string;

  @IsOptional()
  @IsIn(JARVIS_CLIENTS)
  client?: JarvisClient;
}
