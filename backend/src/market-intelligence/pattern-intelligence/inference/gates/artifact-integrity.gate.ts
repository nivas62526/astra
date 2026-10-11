/**
 * ASTRA 006H-B/C — Approved Model Resolver + Artifact Integrity Gate
 *
 * 006H-B: Resolves a model from the registry.
 *   ONLY models with status = APPROVED are usable.
 *   TRAINING / COMPLETED / VALIDATION_PENDING / REJECTED / RETIRED / FAILED
 *   are all rejected.
 *
 *   No model = INFERENCE_UNAVAILABLE (never pick "latest" or "best").
 *
 * 006H-C: Verifies artifact integrity by recalculating the FNV-1a hash.
 *   Mismatch = MODEL_ARTIFACT_CORRUPTED. Inference stops.
 */

import {
  ModelArtifact,
  ModelRegistryEntry,
  ModelRegistryStatus,
  TRAINING_ARTIFACT_VERSION,
} from '../../training/training.types';
import { InferenceModelReference } from '../inference.types';

// ---------------------------------------------------------------------------
// Resolution result
// ---------------------------------------------------------------------------

export interface ModelResolutionResult {
  readonly resolved: boolean;
  readonly artifact: ModelArtifact | null;
  readonly registryEntry: ModelRegistryEntry | null;
  readonly failureReason: string | null;
}

// ---------------------------------------------------------------------------
// Approved Model Resolver
// ---------------------------------------------------------------------------

export class ApprovedModelResolver {
  /**
   * Resolve an approved model artifact.
   *
   * ONLY status = APPROVED is accepted.
   * All other statuses are rejected with explicit reason.
   *
   * @param reference - Model reference from the inference request
   * @param registryEntries - Available registry entries
   * @param artifacts - Available artifacts keyed by model version
   */
  resolve(
    reference: InferenceModelReference,
    registryEntries: readonly ModelRegistryEntry[],
    artifacts: ReadonlyMap<string, ModelArtifact>,
  ): ModelResolutionResult {
    // --- Find registry entry ---
    const entry = registryEntries.find(
      (e) => e.modelVersion === reference.modelVersion,
    );

    if (!entry) {
      return this.fail('MODEL_NOT_FOUND', null);
    }

    // --- Status check ---
    if (entry.status !== 'APPROVED') {
      const reason = this.statusToReason(entry.status);
      return this.fail(reason, entry);
    }

    // --- Load artifact ---
    const artifact = artifacts.get(reference.modelVersion) ?? null;

    if (!artifact) {
      return this.fail('MODEL_NOT_FOUND', entry);
    }

    return Object.freeze({
      resolved: true,
      artifact,
      registryEntry: entry,
      failureReason: null,
    });
  }

  private statusToReason(status: ModelRegistryStatus): string {
    switch (status) {
      case 'TRAINING':
        return 'MODEL_NOT_APPROVED';
      case 'COMPLETED':
        return 'MODEL_NOT_APPROVED';
      case 'VALIDATION_PENDING':
        return 'MODEL_NOT_APPROVED';
      case 'REJECTED':
        return 'MODEL_NOT_APPROVED';
      case 'RETIRED':
        return 'MODEL_RETIRED';
      case 'FAILED':
        return 'MODEL_NOT_APPROVED';
      default:
        return 'MODEL_NOT_APPROVED';
    }
  }

  private fail(
    reason: string,
    entry: ModelRegistryEntry | null,
  ): ModelResolutionResult {
    return Object.freeze({
      resolved: false,
      artifact: null,
      registryEntry: entry,
      failureReason: reason,
    });
  }
}

// ---------------------------------------------------------------------------
// Artifact Integrity Gate
// ---------------------------------------------------------------------------

export class ArtifactIntegrityGate {
  /**
   * Verify artifact integrity by recalculating the hash.
   *
   * Uses the same FNV-1a algorithm as 006F's ArtifactBuilder.
   */
  verify(artifact: ModelArtifact): ArtifactIntegrityResult {
    if (!artifact) {
      return Object.freeze({
        valid: false,
        storedHash: '',
        calculatedHash: '',
        reason: 'Artifact is null or undefined',
      });
    }

    if (!artifact.integrityHash) {
      return Object.freeze({
        valid: false,
        storedHash: '',
        calculatedHash: '',
        reason: 'Artifact missing integrity hash',
      });
    }

    const calculated = this.calculateHash(artifact);
    const valid = calculated === artifact.integrityHash;

    return Object.freeze({
      valid,
      storedHash: artifact.integrityHash,
      calculatedHash: calculated,
      reason: valid ? null : 'Integrity hash mismatch — artifact may be corrupted',
    });
  }

  private calculateHash(artifact: ModelArtifact): string {
    // Exclude metadata.provenance.artifactHash from the hash calculation.
    // The artifactHash field is populated AFTER hashing (circular dependency),
    // so we canonicalize by setting it to '' before hashing.
    const metadata = artifact.metadata;
    const canonicalMetadata = metadata.provenance
      ? {
          ...metadata,
          provenance: {
            ...metadata.provenance,
            artifactHash: '',
          },
        }
      : metadata;

    const json = JSON.stringify({
      metadata: canonicalMetadata,
      model: artifact.model,
      preprocessing: artifact.preprocessing,
    });

    let hash = 0x811c9dc5;
    for (let i = 0; i < json.length; i++) {
      hash ^= json.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }

    return (hash >>> 0).toString(16).padStart(8, '0');
  }
}

export interface ArtifactIntegrityResult {
  readonly valid: boolean;
  readonly storedHash: string;
  readonly calculatedHash: string;
  readonly reason: string | null;
}
