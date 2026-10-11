/**
 * ASTRA 006H-A — Inference Contract Factory
 *
 * Creates default inference configurations and validates them.
 */

import {
  INFERENCE_RESULT_VERSION,
  InferenceConfiguration,
} from './inference.types';

// ---------------------------------------------------------------------------
// Default configuration factory
// ---------------------------------------------------------------------------

export function createDefaultInferenceConfig(
  overrides: Partial<InferenceConfiguration> = {},
): InferenceConfiguration {
  return {
    configVersion: INFERENCE_RESULT_VERSION,
    staleFreshnessMs: 5 * 60 * 1000,         // 5 minutes
    rejectedFreshnessMs: 30 * 60 * 1000,      // 30 minutes
    maxMissingFeaturesAllowed: 5,
    requireApprovedModel: true,
    requireIntegrityVerification: true,
    requireVersionCompatibility: true,
    defaultConfidenceSemantics: 'UNCALIBRATED_SCORE',
    safeFailureOnUnavailable: true,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Configuration validation
// ---------------------------------------------------------------------------

export interface InferenceConfigValidation {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

export function validateInferenceConfig(
  config: InferenceConfiguration,
): InferenceConfigValidation {
  const violations: string[] = [];

  if (!config.configVersion) {
    violations.push('Missing configVersion');
  }

  if (config.staleFreshnessMs <= 0) {
    violations.push('staleFreshnessMs must be > 0');
  }

  if (config.rejectedFreshnessMs <= 0) {
    violations.push('rejectedFreshnessMs must be > 0');
  }

  if (config.rejectedFreshnessMs < config.staleFreshnessMs) {
    violations.push(
      'rejectedFreshnessMs must be >= staleFreshnessMs',
    );
  }

  if (config.maxMissingFeaturesAllowed < 0) {
    violations.push('maxMissingFeaturesAllowed must be >= 0');
  }

  if (config.maxMissingFeaturesAllowed > 55) {
    violations.push('maxMissingFeaturesAllowed must be <= 55');
  }

  return Object.freeze({
    valid: violations.length === 0,
    violations: Object.freeze(violations),
  });
}
