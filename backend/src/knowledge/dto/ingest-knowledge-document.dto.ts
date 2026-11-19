import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class IngestKnowledgeDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2_000_000)
  content: string;

  /**
   * When true, previously indexed chunks for this document are replaced.
   * Re-ingestion is always safe for the document owner because the document
   * and all chunks remain scoped to that owner.
   */
  @IsOptional()
  @IsBoolean()
  replaceExisting?: boolean;
}
