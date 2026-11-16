import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { ASTRA_AGENTS, JARVIS_CLIENTS } from '../contracts/jarvis-turn.types';
import type { AstraAgent, JarvisClient } from '../contracts/jarvis-turn.types';

export class SubmitJarvisTurnDto {
  @IsOptional()
  @IsIn(ASTRA_AGENTS)
  agent?: AstraAgent;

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
