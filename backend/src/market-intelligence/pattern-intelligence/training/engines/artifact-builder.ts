/**
 * ASTRA 006F-J/K — Artifact Builder + Integrity + Model Registry
 *
 * Builds versioned model artifacts, validates integrity via hashing,
 * and manages model lifecycle in the registry.
 */

import {
  ModelArtifact,
  ModelArtifactMetadata,
  ModelRegistryEntry,
  ModelRegistryStatus,
  TrainingConfiguration,
  TrainingDiagnostics,
  TrainingLabelDefinition,
  TrainingProvenance,
  TRAINING_ARTIFACT_VERSION,
} from '../training.types';
import { ModelProvider } from './model-provider';

// ---------------------------------------------------------------------------
// Artifact Builder
// ---------------------------------------------------------------------------

export class ArtifactBuilder {
  /**
   * Build a complete model artifact from a fitted model provider.
   */
  build(
    provider: ModelProvider,
    metadata: Omit<ModelArtifactMetadata, 'artifactVersion' | 'createdAt'>,
    preprocessing: Readonly<Record<string, unknown>>,
  ): ModelArtifact {
    const model = provider.serialize();

    const fullMetadata: ModelArtifactMetadata = {
      ...metadata,
      artifactVersion: TRAINING_ARTIFACT_VERSION,
      createdAt: new Date().toISOString(),
    };

    const artifact: ModelArtifact = {
      metadata: Object.freeze(fullMetadata),
      model: Object.freeze(model),
      preprocessing: Object.freeze(preprocessing),
      integrityHash: '',
    };

    // Calculate hash
    const hash = this.calculateHash(artifact);

    return Object.freeze({
      ...artifact,
      integrityHash: hash,
    });
  }

  /**
   * Simple deterministic hash for artifact integrity.
   * Uses a FNV-1a-like hash of the JSON serialization.
   */
  private calculateHash(
    artifact: Omit<ModelArtifact, 'integrityHash'>,
  ): string {
    const json = JSON.stringify({
      metadata: artifact.metadata,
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

// ---------------------------------------------------------------------------
// Artifact Integrity Validator
// ---------------------------------------------------------------------------

export class ArtifactIntegrityValidator {
  /**
   * Validate artifact integrity.
   */
  validate(artifact: ModelArtifact): {
    valid: boolean;
    violations: string[];
  } {
    const violations: string[] = [];

    // --- Metadata ---
    if (!artifact.metadata) {
      violations.push('Missing artifact metadata');
    }

    if (!artifact.metadata?.modelVersion) {
      violations.push('Missing modelVersion');
    }

    if (
      artifact.metadata?.artifactVersion !==
      TRAINING_ARTIFACT_VERSION
    ) {
      violations.push(
        `Artifact version mismatch: expected ${TRAINING_ARTIFACT_VERSION}, got ${artifact.metadata?.artifactVersion}`,
      );
    }

    // --- Model ---
    if (!artifact.model || typeof artifact.model !== 'object') {
      violations.push('Missing or invalid model payload');
    }

    // --- Preprocessing ---
    if (
      artifact.preprocessing !== null &&
      typeof artifact.preprocessing !== 'object'
    ) {
      violations.push('Invalid preprocessing payload');
    }

    // --- Feature count ---
    if (
      artifact.metadata?.featureCount <= 0 ||
      !Number.isFinite(artifact.metadata?.featureCount)
    ) {
      violations.push('Invalid featureCount');
    }

    // --- Feature names ---
    if (
      !artifact.metadata?.featureNames ||
      artifact.metadata.featureNames.length === 0
    ) {
      violations.push('Missing featureNames');
    }

    if (
      artifact.metadata?.featureNames?.length !==
      artifact.metadata?.featureCount
    ) {
      violations.push(
        'featureNames length does not match featureCount',
      );
    }

    // --- Hash ---
    if (!artifact.integrityHash) {
      violations.push('Missing integrityHash');
    }

    // --- Provenance ---
    if (!artifact.metadata?.provenance) {
      violations.push('Missing provenance');
    }

    // --- Diagnostics ---
    if (!artifact.metadata?.diagnostics) {
      violations.push('Missing diagnostics');
    }

    return {
      valid: violations.length === 0,
      violations,
    };
  }
}

// ---------------------------------------------------------------------------
// Model Registry (in-memory)
// ---------------------------------------------------------------------------

export class ModelRegistry {
  private readonly entries = new Map<string, ModelRegistryEntry>();

  /**
   * Register a new model.
   * Status starts as COMPLETED (not yet evaluated by 006G).
   */
  register(
    modelVersion: string,
    trainingRunId: string,
    datasetVersion: string,
    featureVersion: string,
    artifactHash: string,
  ): ModelRegistryEntry {
    if (this.entries.has(modelVersion)) {
      throw new Error(
        `Model version ${modelVersion} already registered`,
      );
    }

    const now = new Date().toISOString();

    const entry: ModelRegistryEntry = Object.freeze({
      modelVersion,
      status: 'COMPLETED' as ModelRegistryStatus,
      createdAt: now,
      updatedAt: now,
      trainingRunId,
      datasetVersion,
      featureVersion,
      artifactHash,
    });

    this.entries.set(modelVersion, entry);

    return entry;
  }

  /**
   * Update model status (e.g. after 006G evaluation).
   */
  updateStatus(
    modelVersion: string,
    newStatus: ModelRegistryStatus,
  ): ModelRegistryEntry {
    const existing = this.entries.get(modelVersion);

    if (!existing) {
      throw new Error(
        `Model version ${modelVersion} not found in registry`,
      );
    }

    const updated: ModelRegistryEntry = Object.freeze({
      ...existing,
      status: newStatus,
      updatedAt: new Date().toISOString(),
    });

    this.entries.set(modelVersion, updated);

    return updated;
  }

  /**
   * Get the currently approved model version (if any).
   */
  getApproved(): ModelRegistryEntry | null {
    for (const entry of this.entries.values()) {
      if (entry.status === 'APPROVED') {
        return entry;
      }
    }
    return null;
  }

  /**
   * Get a specific model entry.
   */
  get(modelVersion: string): ModelRegistryEntry | null {
    return this.entries.get(modelVersion) ?? null;
  }

  /**
   * List all entries.
   */
  list(): readonly ModelRegistryEntry[] {
    return [...this.entries.values()];
  }
}
