/**
 * ASTRA 006G-B — Artifact Compatibility Gate
 *
 * Validates that a 006F trained model artifact is compatible with the
 * 006G evaluation environment before evaluation begins.
 *
 * Checks:
 *   - Artifact version
 *   - Model version presence
 *   - Model provider metadata
 *   - Feature vocabulary version
 *   - Feature vector version
 *   - Snapshot version
 *   - Feature count (exactly 55)
 *   - Feature name integrity
 *   - Label definition integrity
 *   - Preprocessing state
 *   - Provenance chain
 *   - Artifact integrity hash (recalculated vs stored)
 *
 * If any check fails → EVALUATION BLOCKED.
 *
 * This gate does NOT modify the artifact.
 * This gate does NOT retrain the model.
 */

import {
  ModelArtifact,
  TRAINING_ARTIFACT_VERSION,
} from '../../training/training.types';
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
} from '../../features/pattern-feature.types';
import {
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../../features/pattern-feature.registry';

// ---------------------------------------------------------------------------
// Expected compatibility constants
// ---------------------------------------------------------------------------

const EXPECTED_ARTIFACT_VERSION = TRAINING_ARTIFACT_VERSION;
const EXPECTED_FEATURE_COUNT = 55;
const EXPECTED_SNAPSHOT_VERSION = '006B-SNAPSHOT-1';

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export interface ArtifactCompatibilityResult {
  readonly compatible: boolean;
  readonly violations: readonly string[];
  readonly integrityValid: boolean;
}

// ---------------------------------------------------------------------------
// Artifact Compatibility Gate
// ---------------------------------------------------------------------------

export class ArtifactCompatibilityGate {
  /**
   * Validate a 006F model artifact for 006G evaluation compatibility.
   *
   * Returns a frozen result describing compatibility status and any violations.
   * If incompatible, evaluation must not proceed.
   */
  validate(artifact: ModelArtifact): ArtifactCompatibilityResult {
    const violations: string[] = [];
    let integrityValid = false;

    // --- Existence checks ---
    if (!artifact) {
      violations.push('Artifact is null or undefined');
      return this.buildResult(violations, false);
    }

    if (!artifact.metadata) {
      violations.push('Artifact metadata is missing');
      return this.buildResult(violations, false);
    }

    // --- Artifact version ---
    if (artifact.metadata.artifactVersion !== EXPECTED_ARTIFACT_VERSION) {
      violations.push(
        `Artifact version mismatch: expected ${EXPECTED_ARTIFACT_VERSION}, got ${artifact.metadata.artifactVersion}`,
      );
    }

    // --- Model version ---
    if (!artifact.metadata.modelVersion) {
      violations.push('Missing modelVersion in artifact metadata');
    }

    // --- Model family + algorithm ---
    if (!artifact.metadata.modelFamily) {
      violations.push('Missing modelFamily in artifact metadata');
    }

    if (!artifact.metadata.algorithm) {
      violations.push('Missing algorithm in artifact metadata');
    }

    // --- Feature count ---
    if (artifact.metadata.featureCount !== EXPECTED_FEATURE_COUNT) {
      violations.push(
        `Feature count mismatch: expected ${EXPECTED_FEATURE_COUNT}, got ${artifact.metadata.featureCount}`,
      );
    }

    // --- Feature names ---
    if (
      !artifact.metadata.featureNames ||
      artifact.metadata.featureNames.length === 0
    ) {
      violations.push('Missing featureNames in artifact metadata');
    }

    if (
      artifact.metadata.featureNames &&
      artifact.metadata.featureNames.length !== artifact.metadata.featureCount
    ) {
      violations.push(
        `featureNames length (${artifact.metadata.featureNames.length}) ≠ featureCount (${artifact.metadata.featureCount})`,
      );
    }

    // --- Label definition ---
    if (!artifact.metadata.labelDefinition) {
      violations.push('Missing labelDefinition in artifact metadata');
    } else {
      const ld = artifact.metadata.labelDefinition;

      if (!ld.labelVersion) {
        violations.push('Missing labelVersion in label definition');
      }

      if (!ld.classes || ld.classes.length === 0) {
        violations.push('Missing or empty classes in label definition');
      }

      if (!ld.classEncoding || Object.keys(ld.classEncoding).length === 0) {
        violations.push('Missing or empty classEncoding in label definition');
      }
    }

    // --- Configuration ---
    if (!artifact.metadata.configuration) {
      violations.push('Missing training configuration in artifact metadata');
    }

    // --- Provenance chain ---
    if (!artifact.metadata.provenance) {
      violations.push('Missing provenance in artifact metadata');
    } else {
      const prov = artifact.metadata.provenance;

      if (!prov.sourceDataset) {
        violations.push('Missing sourceDataset in provenance');
      }

      if (!prov.sourceDatasetHash) {
        violations.push('Missing sourceDatasetHash in provenance');
      }

      // --- Feature vocabulary version ---
      if (prov.sourceFeatureVocabulary !== PATTERN_FEATURE_REGISTRY_VERSION) {
        violations.push(
          `Feature vocabulary version mismatch: expected ${PATTERN_FEATURE_REGISTRY_VERSION}, got ${prov.sourceFeatureVocabulary}`,
        );
      }

      // --- Snapshot version ---
      if (prov.compatibility) {
        if (prov.compatibility.snapshotVersion !== EXPECTED_SNAPSHOT_VERSION) {
          violations.push(
            `Snapshot version mismatch: expected ${EXPECTED_SNAPSHOT_VERSION}, got ${prov.compatibility.snapshotVersion}`,
          );
        }

        if (prov.compatibility.vectorVersion !== PATTERN_FEATURE_VECTOR_VERSION) {
          violations.push(
            `Vector version mismatch: expected ${PATTERN_FEATURE_VECTOR_VERSION}, got ${prov.compatibility.vectorVersion}`,
          );
        }

        if (prov.compatibility.contractVersion !== PATTERN_FEATURE_CONTRACT_VERSION) {
          violations.push(
            `Feature contract version mismatch: expected ${PATTERN_FEATURE_CONTRACT_VERSION}, got ${prov.compatibility.contractVersion}`,
          );
        }

        if (prov.compatibility.featureVocabularyVersion !== PATTERN_FEATURE_REGISTRY_VERSION) {
          violations.push(
            `Feature vocabulary version in compatibility mismatch: expected ${PATTERN_FEATURE_REGISTRY_VERSION}, got ${prov.compatibility.featureVocabularyVersion}`,
          );
        }
      } else {
        violations.push('Missing compatibility block in provenance');
      }
    }

    // --- Diagnostics ---
    if (!artifact.metadata.diagnostics) {
      violations.push('Missing diagnostics in artifact metadata');
    }

    // --- Model payload ---
    if (!artifact.model || typeof artifact.model !== 'object') {
      violations.push('Missing or invalid model payload');
    }

    // --- Preprocessing ---
    if (
      artifact.preprocessing !== null &&
      artifact.preprocessing !== undefined &&
      typeof artifact.preprocessing !== 'object'
    ) {
      violations.push('Invalid preprocessing payload');
    }

    // --- Integrity hash ---
    if (!artifact.integrityHash) {
      violations.push('Missing integrityHash');
    } else {
      integrityValid = this.verifyIntegrity(artifact);

      if (!integrityValid) {
        violations.push(
          `Artifact integrity hash mismatch: stored=${artifact.integrityHash}, calculated=${this.calculateHash(artifact)}`,
        );
      }
    }

    return this.buildResult(violations, integrityValid);
  }

  // =========================================================================
  // Integrity hash recalculation
  // =========================================================================

  /**
   * Recalculate the integrity hash of the artifact and compare.
   */
  verifyIntegrity(artifact: ModelArtifact): boolean {
    const calculated = this.calculateHash(artifact);
    return calculated === artifact.integrityHash;
  }

  /**
   * FNV-1a hash matching 006F's ArtifactBuilder.
   */
  private calculateHash(artifact: ModelArtifact): string {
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

  // =========================================================================
  // Result builder
  // =========================================================================

  private buildResult(
    violations: string[],
    integrityValid: boolean,
  ): ArtifactCompatibilityResult {
    return Object.freeze({
      compatible: violations.length === 0,
      violations: Object.freeze(violations),
      integrityValid,
    });
  }
}
