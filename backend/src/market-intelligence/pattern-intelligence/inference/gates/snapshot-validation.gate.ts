/**
 * ASTRA 006H-F — Snapshot Validation Gate
 *
 * Validates the PatternSnapshot before inference:
 *   - Version fields
 *   - Identity fields (symbol, exchange, assetType, currency, timeframe)
 *   - Timestamp validity (not future, not stale)
 *   - Snapshot quality
 *
 * Stale snapshot produces STALE_WARNING or STALE_REJECTED.
 * Future timestamp produces FUTURE_DATA_DETECTED.
 * Invalid quality produces immediate stop.
 */

import {
  PATTERN_FEATURE_CONTRACT_VERSION,
  PATTERN_FEATURE_VECTOR_VERSION,
  PATTERN_SNAPSHOT_VERSION,
} from '../../features/pattern-feature.types';
import {
  InferenceConfiguration,
  InferenceSnapshotRef,
  SnapshotFreshness,
} from '../inference.types';

// ---------------------------------------------------------------------------
// Snapshot validation result
// ---------------------------------------------------------------------------

export interface SnapshotValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
  readonly freshness: SnapshotFreshness | null;
  readonly staleDeltaMs: number;
  readonly futureDeltaMs: number;
}

// ---------------------------------------------------------------------------
// Snapshot Validation Gate
// ---------------------------------------------------------------------------

export class SnapshotValidationGate {
  /**
   * Validate a snapshot reference for inference.
   *
   * @param snapshotRef  - The snapshot reference from the inference request
   * @param quality      - The quality indicator from the snapshot data
   * @param config       - The inference configuration (freshness limits)
   * @param nowMs        - Current time in milliseconds (injectable for testing)
   */
  validate(
    snapshotRef: InferenceSnapshotRef,
    quality: string | null | undefined,
    config: InferenceConfiguration,
    nowMs: number = Date.now(),
  ): SnapshotValidationResult {
    const violations: string[] = [];
    let freshness: SnapshotFreshness | null = null;
    let staleDeltaMs = 0;
    let futureDeltaMs = 0;

    // --- Version fields ---
    if (!snapshotRef.snapshotVersion) {
      violations.push('Missing snapshotVersion');
    } else if (snapshotRef.snapshotVersion !== PATTERN_SNAPSHOT_VERSION) {
      violations.push(
        `snapshotVersion mismatch: expected ${PATTERN_SNAPSHOT_VERSION}, got ${snapshotRef.snapshotVersion}`,
      );
    }

    if (!snapshotRef.contractVersion) {
      violations.push('Missing contractVersion');
    } else if (snapshotRef.contractVersion !== PATTERN_FEATURE_CONTRACT_VERSION) {
      violations.push(
        `contractVersion mismatch: expected ${PATTERN_FEATURE_CONTRACT_VERSION}, got ${snapshotRef.contractVersion}`,
      );
    }

    if (!snapshotRef.vectorVersion) {
      violations.push('Missing vectorVersion');
    } else if (snapshotRef.vectorVersion !== PATTERN_FEATURE_VECTOR_VERSION) {
      violations.push(
        `vectorVersion mismatch: expected ${PATTERN_FEATURE_VECTOR_VERSION}, got ${snapshotRef.vectorVersion}`,
      );
    }

    // --- Identity fields ---
    if (!snapshotRef.symbol || snapshotRef.symbol.trim() === '') {
      violations.push('Missing or empty symbol');
    }

    if (!snapshotRef.exchange || snapshotRef.exchange.trim() === '') {
      violations.push('Missing or empty exchange');
    }

    if (!snapshotRef.assetType || snapshotRef.assetType.trim() === '') {
      violations.push('Missing or empty assetType');
    }

    if (!snapshotRef.currency || snapshotRef.currency.trim() === '') {
      violations.push('Missing or empty currency');
    }

    if (!snapshotRef.timeframe || snapshotRef.timeframe.trim() === '') {
      violations.push('Missing or empty timeframe');
    }

    // --- Timestamp validation ---
    if (!snapshotRef.timestamp) {
      violations.push('Missing snapshot timestamp');
    } else {
      const timestampMs = new Date(snapshotRef.timestamp).getTime();

      if (isNaN(timestampMs)) {
        violations.push(`Invalid snapshot timestamp: '${snapshotRef.timestamp}'`);
      } else {
        // Check for future timestamp — critical leakage condition
        if (timestampMs > nowMs) {
          futureDeltaMs = timestampMs - nowMs;
          violations.push(
            `FUTURE_DATA_DETECTED: snapshot timestamp ${snapshotRef.timestamp} is ${futureDeltaMs}ms in the future`,
          );
        } else {
          // Check staleness
          staleDeltaMs = nowMs - timestampMs;

          if (staleDeltaMs > config.rejectedFreshnessMs) {
            freshness = 'STALE_REJECTED';
            violations.push(
              `Snapshot is too stale: ${staleDeltaMs}ms old (limit: ${config.rejectedFreshnessMs}ms)`,
            );
          } else if (staleDeltaMs > config.staleFreshnessMs) {
            freshness = 'STALE_WARNING';
            // Warning only, not a hard failure by default
          } else {
            freshness = 'FRESH';
          }
        }
      }
    }

    // --- Quality check ---
    if (quality === 'INVALID') {
      violations.push('Snapshot quality is INVALID — inference must stop');
    }

    return Object.freeze({
      valid: violations.length === 0,
      violations: Object.freeze(violations),
      freshness,
      staleDeltaMs,
      futureDeltaMs,
    });
  }
}
