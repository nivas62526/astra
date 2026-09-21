import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateMessageDto {
  @IsIn(['user', 'assistant', 'system'])
  role: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  content: string;
}
