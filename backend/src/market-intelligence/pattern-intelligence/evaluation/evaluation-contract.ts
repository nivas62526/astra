/**
 * ASTRA 006G-A — Evaluation Contract
 *
 * Central configuration factory and validation for the 006G evaluation layer.
 *
 * This file:
 *   - Creates the default EvaluationConfiguration
 *   - Validates configuration integrity
 *   - Enforces version constants
 *
 * It does NOT modify 006F or 006E.
 */

import {
  EVALUATION_CONTRACT_VERSION,
  EVALUATION_CONFIG_VERSION,
  EVALUATION_SCHEMA_VERSION,
  EVALUATION_ARTIFACT_VERSION,
  EvaluationConfiguration,
  AcceptanceCriteria,
} from './evaluation.types';

// ---------------------------------------------------------------------------
// Default acceptance criteria
// ---------------------------------------------------------------------------

const DEFAULT_ACCEPTANCE_CRITERIA: AcceptanceCriteria = Object.freeze({
  minimumF1: 0.45,
  minimumBalancedAccuracy: 0.45,
  maximumCalibrationError: 0.20,
  maximumOverfitGap: 0.15,
  minimumBaselineImprovement: 0.02,
  maximumWalkForwardVariance: 0.15,
  minimumCoverage: 0.10,
  minimumStabilityScore: 0.50,
});

// ---------------------------------------------------------------------------
// Default evaluation thresholds
// ---------------------------------------------------------------------------

const DEFAULT_THRESHOLDS: readonly number[] = Object.freeze([
  0.50, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90,
]);

// ---------------------------------------------------------------------------
// Default evaluation configuration
// ---------------------------------------------------------------------------

export function createDefaultEvaluationConfig(
  overrides?: Partial<EvaluationConfiguration>,
): EvaluationConfiguration {
  const defaults: EvaluationConfiguration = {
    configVersion: EVALUATION_CONFIG_VERSION,
    walkForwardWindows: 4,
    minimumSamplesPerWindow: 30,
    minimumSamplesPerRegime: 20,
    minimumSamplesPerTimeframe: 20,
    minimumSamplesPerSymbol: 20,
    calibrationBins: 5,
    thresholds: DEFAULT_THRESHOLDS,
    purgeWindowBars: 5,
    embargoWindowBars: 3,
    acceptanceCriteria: DEFAULT_ACCEPTANCE_CRITERIA,
  };

  if (!overrides) return Object.freeze(defaults);

  return Object.freeze({
    ...defaults,
    ...overrides,
    acceptanceCriteria: overrides.acceptanceCriteria
      ? Object.freeze({
          ...defaults.acceptanceCriteria,
          ...overrides.acceptanceCriteria,
        })
      : defaults.acceptanceCriteria,
  });
}

// ---------------------------------------------------------------------------
// Configuration validation
// ---------------------------------------------------------------------------

export interface ConfigurationValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

export function validateEvaluationConfig(
  config: EvaluationConfiguration,
): ConfigurationValidationResult {
  const violations: string[] = [];

  if (config.configVersion !== EVALUATION_CONFIG_VERSION) {
    violations.push(
      `Config version mismatch: expected ${EVALUATION_CONFIG_VERSION}, got ${config.configVersion}`,
    );
  }

  if (config.walkForwardWindows < 1) {
    violations.push('walkForwardWindows must be ≥ 1');
  }

  if (config.minimumSamplesPerWindow < 1) {
    violations.push('minimumSamplesPerWindow must be ≥ 1');
  }

  if (config.calibrationBins < 2) {
    violations.push('calibrationBins must be ≥ 2');
  }

  if (!config.thresholds || config.thresholds.length === 0) {
    violations.push('thresholds must not be empty');
  }

  for (const t of config.thresholds) {
    if (t < 0 || t > 1 || !Number.isFinite(t)) {
      violations.push(`Invalid threshold value: ${t}`);
    }
  }

  if (config.purgeWindowBars < 0) {
    violations.push('purgeWindowBars must be ≥ 0');
  }

  if (config.embargoWindowBars < 0) {
    violations.push('embargoWindowBars must be ≥ 0');
  }

  // --- Acceptance criteria ---
  const ac = config.acceptanceCriteria;

  if (ac.minimumF1 < 0 || ac.minimumF1 > 1) {
    violations.push('minimumF1 must be in [0, 1]');
  }

  if (ac.minimumBalancedAccuracy < 0 || ac.minimumBalancedAccuracy > 1) {
    violations.push('minimumBalancedAccuracy must be in [0, 1]');
  }

  if (ac.maximumCalibrationError < 0 || ac.maximumCalibrationError > 1) {
    violations.push('maximumCalibrationError must be in [0, 1]');
  }

  if (ac.maximumOverfitGap < 0 || ac.maximumOverfitGap > 1) {
    violations.push('maximumOverfitGap must be in [0, 1]');
  }

  if (ac.minimumCoverage < 0 || ac.minimumCoverage > 1) {
    violations.push('minimumCoverage must be in [0, 1]');
  }

  if (ac.minimumStabilityScore < 0 || ac.minimumStabilityScore > 1) {
    violations.push('minimumStabilityScore must be in [0, 1]');
  }

  return Object.freeze({
    valid: violations.length === 0,
    violations: Object.freeze(violations),
  });
}

// ---------------------------------------------------------------------------
// Version compatibility check
// ---------------------------------------------------------------------------

export function getEvaluationVersions(): Readonly<{
  contractVersion: string;
  schemaVersion: string;
  artifactVersion: string;
  configVersion: string;
}> {
  return Object.freeze({
    contractVersion: EVALUATION_CONTRACT_VERSION,
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    artifactVersion: EVALUATION_ARTIFACT_VERSION,
    configVersion: EVALUATION_CONFIG_VERSION,
  });
}
