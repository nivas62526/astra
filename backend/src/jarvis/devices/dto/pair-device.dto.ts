import {
  IsIn,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { JARVIS_CLIENTS } from '../../contracts/jarvis-turn.types';
import type { JarvisClient } from '../../contracts/jarvis-turn.types';

export class CreatePairingDto {
  @IsIn(JARVIS_CLIENTS)
  client: JarvisClient;
}

export class ClaimPairingDto {
  @IsString()
  @MinLength(8)
  @MaxLength(12)
  code: string;

  @IsIn(JARVIS_CLIENTS)
  client: JarvisClient;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  deviceId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(150)
  displayName: string;
}
