/**
 * ASTRA 006H-U — Inference Result Registry
 *
 * Persists structured inference results when persistence is required.
 *
 * Result format: '006H-RESULT-1'
 *
 * Includes:
 *   request, model, input metadata, prediction, quality,
 *   provenance, warnings, status, timestamp
 *
 * Does NOT unnecessarily persist raw sensitive data.
 *
 * Supports idempotency via inferenceKey:
 *   same observation + model + artifact + config → same key
 *
 * Concurrency safety: each request gets an isolated result entry.
 * The registry itself is a simple in-memory store for v1.0.
 * Production implementations would use a durable store.
 */

import {
  INFERENCE_RESULT_VERSION,
  InferenceResult,
} from '../inference.types';

// ---------------------------------------------------------------------------
// Registry entry
// ---------------------------------------------------------------------------

export interface InferenceRegistryEntry {
  readonly inferenceKey: string;
  readonly inferenceId: string;
  readonly requestId: string;
  readonly observationId: string;
  readonly modelVersion: string;
  readonly artifactVersion: string;
  readonly resultVersion: typeof INFERENCE_RESULT_VERSION;
  readonly status: string;
  readonly result: InferenceResult;
  readonly persistedAt: string;
}

// ---------------------------------------------------------------------------
// Inference key generator
// ---------------------------------------------------------------------------

export function buildInferenceKey(
  observationId: string,
  modelVersion: string,
  artifactVersion: string,
  inferenceContractVersion: string,
): string {
  const raw = [
    observationId,
    modelVersion,
    artifactVersion,
    inferenceContractVersion,
  ].join('::');

  // FNV-1a hash for stable, deterministic key
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------
// Inference Result Registry (v1.0 in-memory)
// ---------------------------------------------------------------------------

export class InferenceResultRegistry {
  /**
   * Map of inferenceKey → most recent InferenceRegistryEntry.
   *
   * Per 006H-Y: each entry is isolated per inference.
   * The map is safe for concurrent reads but writes should be serialized.
   */
  private readonly store = new Map<string, InferenceRegistryEntry>();

  /**
   * Persist an inference result.
   *
   * @param inferenceKey - Idempotency key
   * @param result       - Full inference result to persist
   * @param modelVersion - Model version for indexing
   * @param nowMs        - Timestamp for this persistence (injectable for tests)
   */
  persist(
    inferenceKey: string,
    result: InferenceResult,
    modelVersion: string,
    artifactVersion: string,
    nowMs: number = Date.now(),
  ): InferenceRegistryEntry {
    const entry: InferenceRegistryEntry = Object.freeze({
      inferenceKey,
      inferenceId: result.inferenceId,
      requestId: result.requestId,
      observationId: result.provenance?.observationId ?? '',
      modelVersion,
      artifactVersion,
      resultVersion: INFERENCE_RESULT_VERSION,
      status: result.status,
      result,
      persistedAt: new Date(nowMs).toISOString(),
    });

    this.store.set(inferenceKey, entry);
    return entry;
  }

  /**
   * Look up a previously persisted result.
   */
  lookup(inferenceKey: string): InferenceRegistryEntry | null {
    return this.store.get(inferenceKey) ?? null;
  }

  /**
   * Check if a result already exists for this key (idempotency check).
   */
  exists(inferenceKey: string): boolean {
    return this.store.has(inferenceKey);
  }

  /**
   * Return all persisted entries (for observability/testing).
   */
  getAll(): readonly InferenceRegistryEntry[] {
    return Object.freeze(Array.from(this.store.values()));
  }

  /**
   * Clear all entries (for testing only).
   */
  clear(): void {
    this.store.clear();
  }

  /**
   * Return the count of persisted results.
   */
  get size(): number {
    return this.store.size;
  }
}
