/**
 * ASTRA 006H-Q — Provenance Builder
 *
 * Every inference must be traceable.
 *
 * Records complete provenance so ASTRA can answer:
 *   "Exactly what did ASTRA feed into the model?"
 *   "Why did ASTRA produce this model signal?"
 *
 * Provenance includes:
 *   inferenceId, observationId, requestId
 *   modelVersion, artifactVersion, artifactHash
 *   evaluationVersion, featureVectorVersion, featureVocabularyVersion
 *   snapshotVersion, preprocessingVersion
 *   inferenceContractVersion, timestamp, source
 *   featureCount, missingCount, invalidCount, imputedCount
 *   preprocessingHash, inputHash
 */

import {
  INFERENCE_CONTRACT_VERSION,
  InferenceProvenance,
  InferenceSnapshotRef,
} from '../inference.types';
import { ModelArtifact } from '../../training/training.types';
import { PreprocessingResult } from './preprocessing.engine';
import { OrderedFeatureVector } from './feature-extraction.engine';

// ---------------------------------------------------------------------------
// Provenance build input
// ---------------------------------------------------------------------------

export interface ProvenanceBuildInput {
  readonly inferenceId: string;
  readonly requestId: string;
  readonly observationId: string;
  readonly artifact: ModelArtifact;
  readonly evaluationVersion: string;
  readonly snapshotRef: InferenceSnapshotRef;
  readonly vector: OrderedFeatureVector;
  readonly preprocessing: PreprocessingResult;
  readonly source: string;
  readonly nowMs: number;
}

// ---------------------------------------------------------------------------
// Provenance validation result
// ---------------------------------------------------------------------------

export interface ProvenanceValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

// ---------------------------------------------------------------------------
// Provenance Builder
// ---------------------------------------------------------------------------

export class ProvenanceBuilder {
  /**
   * Build a complete, immutable provenance record for the inference.
   */
  build(input: ProvenanceBuildInput): InferenceProvenance {
    const inputHash = this.computeInputHash(
      input.vector,
      input.preprocessing.preprocessingHash,
    );

    return Object.freeze({
      inferenceId: input.inferenceId,
      observationId: input.observationId,
      requestId: input.requestId,
      modelVersion: input.artifact.metadata.modelVersion,
      artifactVersion: input.artifact.metadata.artifactVersion,
      artifactHash: input.artifact.integrityHash,
      evaluationVersion: input.evaluationVersion,
      featureVectorVersion: input.snapshotRef.vectorVersion,
      featureVocabularyVersion: input.snapshotRef.featureVocabularyVersion,
      snapshotVersion: input.snapshotRef.snapshotVersion,
      preprocessingVersion:
        (input.artifact.preprocessing as Record<string, unknown>)['preprocessingVersion'] as string ?? 'unknown',
      inferenceContractVersion: INFERENCE_CONTRACT_VERSION,
      timestamp: new Date(input.nowMs).toISOString(),
      source: input.source,
      featureCount: input.vector.count,
      missingCount: input.vector.missingCount,
      invalidCount: input.vector.invalidCount,
      imputedCount: input.preprocessing.imputedCount,
      preprocessingHash: input.preprocessing.preprocessingHash,
      inputHash,
    });
  }

  /**
   * Validate that a provenance record is complete.
   *
   * All required fields must be non-empty.
   */
  validate(provenance: InferenceProvenance): ProvenanceValidationResult {
    const violations: string[] = [];

    const requiredStrings: Array<keyof InferenceProvenance> = [
      'inferenceId',
      'observationId',
      'requestId',
      'modelVersion',
      'artifactVersion',
      'artifactHash',
      'featureVectorVersion',
      'snapshotVersion',
      'inferenceContractVersion',
      'timestamp',
      'source',
      'preprocessingHash',
      'inputHash',
    ];

    for (const field of requiredStrings) {
      const val = provenance[field];
      if (!val || (typeof val === 'string' && val.trim() === '')) {
        violations.push(`Provenance field '${field}' is missing or empty`);
      }
    }

    if (provenance.featureCount !== 55) {
      violations.push(
        `Provenance featureCount should be 55, got ${provenance.featureCount}`,
      );
    }

    if (provenance.inferenceContractVersion !== INFERENCE_CONTRACT_VERSION) {
      violations.push(
        `Provenance inferenceContractVersion mismatch: expected ${INFERENCE_CONTRACT_VERSION}`,
      );
    }

    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze(violations),
    });
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  /**
   * FNV-1a hash of the input vector for exact reproducibility tracking.
   */
  private computeInputHash(
    vector: OrderedFeatureVector,
    preprocessingHash: string,
  ): string {
    const key = [
      ...vector.values.map(v => (v ?? 'null').toString()),
      preprocessingHash,
    ].join('|');

    let hash = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }
}
