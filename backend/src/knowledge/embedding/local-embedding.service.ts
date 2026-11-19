import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';

const DIMENSION = 256;
const MAX_TOKENS = 4_000;

/**
 * Deterministic, dependency-free local embedding for grounded retrieval.
 *
 * It is deliberately labelled "local-hash-v1" in every stored chunk and search
 * response. It is not a semantic transformer embedding and must not be
 * presented as one. It provides reproducible lexical retrieval in environments
 * where no external embedding provider is configured, while preserving the
 * same vector contract so a real provider can replace it later.
 */
@Injectable()
export class LocalEmbeddingService {
  static readonly provider = 'local-hash-v1';
  static readonly model = 'hashed-lexical-256';
  static readonly dimension = DIMENSION;

  embed(text: string): number[] {
    const vector = new Array<number>(DIMENSION).fill(0);
    const tokens = this.tokenize(text).slice(0, MAX_TOKENS);
    const termFrequency = new Map<string, number>();

    for (const token of tokens) {
      termFrequency.set(token, (termFrequency.get(token) ?? 0) + 1);
    }

    for (const [token, frequency] of termFrequency) {
      const digest = createHash('sha256').update(token).digest();
      const bucket = digest.readUInt32BE(0) % DIMENSION;
      const weight = 1 + Math.log(frequency);
      vector[bucket] += weight;
    }

    const magnitude = Math.sqrt(
      vector.reduce((sum, value) => sum + value * value, 0),
    );

    if (magnitude === 0) {
      return vector;
    }

    return vector.map((value) => value / magnitude);
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .normalize('NFKC')
      .split(/[^a-z0-9]+/g)
      .filter((token) => token.length > 1);
  }
}
