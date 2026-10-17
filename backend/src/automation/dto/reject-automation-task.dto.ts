import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RejectAutomationTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
