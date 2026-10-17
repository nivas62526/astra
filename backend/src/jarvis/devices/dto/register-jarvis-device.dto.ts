import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { JARVIS_CLIENTS } from '../../contracts/jarvis-turn.types';
import type { JarvisClient } from '../../contracts/jarvis-turn.types';

export class RegisterJarvisDeviceDto {
  @IsIn(JARVIS_CLIENTS)
  client: JarvisClient;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  deviceId: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  displayName?: string;
}
