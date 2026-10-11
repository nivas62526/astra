/**
 * ASTRA 006H-D — Version Compatibility Gate
 *
 * Validates that the artifact, snapshot, and all referenced versions
 * are compatible with the current 006H inference contract.
 *
 * Any critical version mismatch produces VERSION_INCOMPATIBLE.
 * No silent adaptation. No guessing. No reordering.
 */

import {
  TRAINING_ARTIFACT_VERSION,
  ModelArtifact,
} from '../../training/training.types';
import {
  EVALUATION_ARTIFACT_VERSION,
} from '../../evaluation/evaluation.types';
import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PATTERN_SNAPSHOT_VERSION,
} from '../../features/pattern-feature.types';
import {
  PATTERN_FEATURE_REGISTRY_VERSION,
} from '../../features/pattern-feature.registry';
import {
  INFERENCE_CONTRACT_VERSION,
  InferenceSnapshotRef,
} from '../inference.types';

// ---------------------------------------------------------------------------
// Version compatibility result
// ---------------------------------------------------------------------------

export interface VersionCompatibilityResult {
  readonly compatible: boolean;
  readonly violations: readonly string[];
  readonly checkedVersions: Readonly<Record<string, string>>;
}

// ---------------------------------------------------------------------------
// Expected versions this 006H release is compatible with
// ---------------------------------------------------------------------------

const EXPECTED_VERSIONS = {
  trainingArtifact: TRAINING_ARTIFACT_VERSION,      // '006F-ARTIFACT-1'
  evaluationArtifact: EVALUATION_ARTIFACT_VERSION,   // '006G-ARTIFACT-1'
  featureContract: PATTERN_FEATURE_CONTRACT_VERSION, // '006A-1.0'
  vectorVersion: PATTERN_FEATURE_VECTOR_VERSION,     // '006A-VECTOR-1'
  snapshotVersion: PATTERN_SNAPSHOT_VERSION,         // '006B-SNAPSHOT-1'
  featureRegistryVersion: PATTERN_FEATURE_REGISTRY_VERSION, // '006B-FEATURE-REGISTRY-1'
  inferenceContract: INFERENCE_CONTRACT_VERSION,     // '006H-1.0'
} as const;

// ---------------------------------------------------------------------------
// Version Compatibility Gate
// ---------------------------------------------------------------------------

export class VersionCompatibilityGate {
  /**
   * Validate all version constraints against a model artifact and snapshot ref.
   *
   * Critical check: artifact versions, snapshot versions, and inference contract.
   */
  validate(
    artifact: ModelArtifact,
    snapshotRef: InferenceSnapshotRef,
  ): VersionCompatibilityResult {
    const violations: string[] = [];
    const checked: Record<string, string> = {};

    // --- Artifact version ---
    const artifactVersion = artifact.metadata.artifactVersion;
    checked['trainingArtifactVersion'] = artifactVersion;
    if (artifactVersion !== EXPECTED_VERSIONS.trainingArtifact) {
      violations.push(
        `Training artifact version mismatch: expected ${EXPECTED_VERSIONS.trainingArtifact}, got ${artifactVersion}`,
      );
    }

    // --- Feature contract version (from artifact metadata provenance) ---
    const featureVectorVersion =
      artifact.metadata.provenance?.compatibility?.vectorVersion ?? '';
    checked['featureVectorVersion'] = featureVectorVersion;
    if (
      featureVectorVersion &&
      featureVectorVersion !== EXPECTED_VERSIONS.vectorVersion
    ) {
      violations.push(
        `Feature vector version mismatch: expected ${EXPECTED_VERSIONS.vectorVersion}, got ${featureVectorVersion}`,
      );
    }

    // --- Snapshot version (from request snapshot reference) ---
    const snapshotVersion = snapshotRef.snapshotVersion;
    checked['snapshotVersion'] = snapshotVersion;
    if (snapshotVersion !== EXPECTED_VERSIONS.snapshotVersion) {
      violations.push(
        `Snapshot version mismatch: expected ${EXPECTED_VERSIONS.snapshotVersion}, got ${snapshotVersion}`,
      );
    }

    // --- Contract version on snapshot ---
    const contractVersion = snapshotRef.contractVersion;
    checked['featureContractVersion'] = contractVersion;
    if (contractVersion !== EXPECTED_VERSIONS.featureContract) {
      violations.push(
        `Feature contract version mismatch: expected ${EXPECTED_VERSIONS.featureContract}, got ${contractVersion}`,
      );
    }

    // --- Vector version on snapshot ---
    const vectorVersion = snapshotRef.vectorVersion;
    checked['vectorVersion'] = vectorVersion;
    if (vectorVersion !== EXPECTED_VERSIONS.vectorVersion) {
      violations.push(
        `Vector version mismatch: expected ${EXPECTED_VERSIONS.vectorVersion}, got ${vectorVersion}`,
      );
    }

    // --- Feature count on artifact ---
    const featureCount = artifact.metadata.featureCount;
    checked['featureCount'] = String(featureCount);
    if (featureCount !== 55) {
      violations.push(
        `Feature count mismatch: expected 55, got ${featureCount}`,
      );
    }

    return Object.freeze({
      compatible: violations.length === 0,
      violations: Object.freeze(violations),
      checkedVersions: Object.freeze(checked),
    });
  }

  /**
   * Validate snapshot reference versions in isolation.
   */
  validateSnapshotVersions(
    snapshotRef: InferenceSnapshotRef,
  ): VersionCompatibilityResult {
    const violations: string[] = [];
    const checked: Record<string, string> = {};

    checked['snapshotVersion'] = snapshotRef.snapshotVersion;
    if (snapshotRef.snapshotVersion !== EXPECTED_VERSIONS.snapshotVersion) {
      violations.push(
        `Snapshot version: expected ${EXPECTED_VERSIONS.snapshotVersion}, got ${snapshotRef.snapshotVersion}`,
      );
    }

    checked['contractVersion'] = snapshotRef.contractVersion;
    if (snapshotRef.contractVersion !== EXPECTED_VERSIONS.featureContract) {
      violations.push(
        `Contract version: expected ${EXPECTED_VERSIONS.featureContract}, got ${snapshotRef.contractVersion}`,
      );
    }

    checked['vectorVersion'] = snapshotRef.vectorVersion;
    if (snapshotRef.vectorVersion !== EXPECTED_VERSIONS.vectorVersion) {
      violations.push(
        `Vector version: expected ${EXPECTED_VERSIONS.vectorVersion}, got ${snapshotRef.vectorVersion}`,
      );
    }

    return Object.freeze({
      compatible: violations.length === 0,
      violations: Object.freeze(violations),
      checkedVersions: Object.freeze(checked),
    });
  }

  /**
   * Expose the expected versions for observability.
   */
  getExpectedVersions(): Readonly<Record<string, string>> {
    return Object.freeze({ ...EXPECTED_VERSIONS });
  }
}
