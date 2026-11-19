import { Injectable } from '@nestjs/common';

export interface KnowledgeTextChunk {
  index: number;
  content: string;
  characterCount: number;
  tokenCount: number;
}

@Injectable()
export class KnowledgeChunkingService {
  static readonly defaultMaxCharacters = 900;
  static readonly defaultOverlapCharacters = 150;

  chunk(
    content: string,
    maxCharacters = KnowledgeChunkingService.defaultMaxCharacters,
    overlapCharacters = KnowledgeChunkingService.defaultOverlapCharacters,
  ): KnowledgeTextChunk[] {
    const normalized = content.replace(/\r\n/g, '\n').trim();

    if (!normalized) {
      return [];
    }

    if (maxCharacters < 100) {
      throw new Error('Chunk size must be at least 100 characters.');
    }

    if (overlapCharacters < 0 || overlapCharacters >= maxCharacters) {
      throw new Error(
        'Chunk overlap must be non-negative and smaller than the chunk size.',
      );
    }

    const chunks: KnowledgeTextChunk[] = [];
    let start = 0;

    while (start < normalized.length) {
      let end = Math.min(start + maxCharacters, normalized.length);

      if (end < normalized.length) {
        const boundary = this.findBoundary(normalized, start, end);
        if (boundary > start + maxCharacters / 2) {
          end = boundary;
        }
      }

      const text = normalized.slice(start, end).trim();

      if (text) {
        chunks.push({
          index: chunks.length,
          content: text,
          characterCount: text.length,
          tokenCount: this.countTokens(text),
        });
      }

      if (end >= normalized.length) {
        break;
      }

      start = Math.max(end - overlapCharacters, start + 1);
    }

    return chunks;
  }

  private findBoundary(text: string, start: number, end: number): number {
    const window = text.slice(start, end);
    const paragraph = window.lastIndexOf('\n\n');

    if (paragraph > 0) {
      return start + paragraph + 2;
    }

    const sentence = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('! '),
      window.lastIndexOf('? '),
    );

    if (sentence > 0) {
      return start + sentence + 2;
    }

    const whitespace = window.lastIndexOf(' ');
    return whitespace > 0 ? start + whitespace + 1 : end;
  }

  private countTokens(text: string): number {
    return text.split(/\s+/).filter(Boolean).length;
  }
}
