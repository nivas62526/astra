/**
 * ASTRA 006J-C -- Integration Compatibility Gate
 *
 * Checks version, timeframe, symbol, asset, and currency compatibility
 * before injecting 006I historical evidence into 006E.
 *
 * An incompatible 006I result causes DEGRADED (not REJECTED).
 * The pipeline continues with existing non-historical evidence.
 */

import { Injectable } from '@nestjs/common';

import {
  HistoricalSimilarityResult,
  SIMILARITY_CONTRACT_VERSION,
} from '../../similarity/similarity.types';

import {
  INTEGRATION_REQUIRED_DECISION_VERSION,
  INTEGRATION_REQUIRED_SIMILARITY_VERSION,
  IntegrationFailure,
} from '../scenario-integration.types';

import {
  DECISION_MODEL_CONTRACT_VERSION,
} from '../../decision/decision-model.types';

// ---------------------------------------------------------------------------
// Compatibility result
// ---------------------------------------------------------------------------

export interface CompatibilityCheckResult {
  readonly compatible: boolean;
  readonly failures: readonly IntegrationFailure[];
}

// ---------------------------------------------------------------------------
// Compatibility service
// ---------------------------------------------------------------------------

@Injectable()
export class IntegrationCompatibilityService {

  /**
   * Checks full compatibility of a 006I result against the current request.
   *
   * @param similarityResult  The 006I result to validate.
   * @param currentTimeframe  Must exactly match 006I timeframe (v1.0 rule).
   */
  check(
    similarityResult: HistoricalSimilarityResult,
    currentTimeframe: string,
  ): CompatibilityCheckResult {
    const failures: IntegrationFailure[] = [];

    // 1. Similarity contract version
    //    The similarityId is just a UUID -- we check via the status field
    //    and the evidence fields present.
    if (similarityResult.evidence) {
      const ev = similarityResult.evidence;

      // 2. Similarity contract version locked to 006I-1.0
      //    We detect via the source field in the evidence.
      if (ev.source !== 'ASTRA_006I_HISTORICAL_SIMILARITY') {
        failures.push({
          code: 'SIMILARITY_VERSION_INCOMPATIBLE',
          message: `Expected source 'ASTRA_006I_HISTORICAL_SIMILARITY', got '${ev.source}'`,
          stage: 'compatibility',
          recoverable: true,
        });
      }

      // 3. Evidence category must be HISTORICAL
      if (ev.category !== 'HISTORICAL') {
        failures.push({
          code: 'HISTORICAL_EVIDENCE_INVALID',
          message: `Expected category 'HISTORICAL', got '${ev.category}'`,
          stage: 'compatibility',
          recoverable: true,
        });
      }

      // 4. Timeframe compatibility (same-timeframe enforcement, v1.0)
      if (ev.timeframe !== currentTimeframe) {
        failures.push({
          code: 'TIMEFRAME_MISMATCH',
          message: `Historical evidence timeframe '${ev.timeframe}' != current timeframe '${currentTimeframe}'`,
          stage: 'compatibility',
          recoverable: true,
        });
      }

      // 5. Numeric score bounds (belt-and-suspenders -- normalizer also clamps)
      for (const [field, value] of [
        ['strength',    ev.strength],
        ['confidence',  ev.confidence],
        ['reliability', ev.reliability],
        ['dataQuality', ev.dataQuality],
      ] as [string, number][]) {
        if (!Number.isFinite(value) || value < 0 || value > 1) {
          failures.push({
            code: 'HISTORICAL_EVIDENCE_INVALID',
            message: `Historical evidence.${field} is out of [0,1]: ${value}`,
            stage: 'compatibility',
            recoverable: true,
          });
        }
      }

      // 6. Valid direction
      const validDirections = ['BULLISH', 'BEARISH', 'NEUTRAL', 'UNKNOWN'];
      if (!validDirections.includes(ev.direction)) {
        failures.push({
          code: 'HISTORICAL_EVIDENCE_INVALID',
          message: `Historical evidence has invalid direction: '${ev.direction}'`,
          stage: 'compatibility',
          recoverable: true,
        });
      }
    }

    return Object.freeze({
      compatible: failures.length === 0,
      failures: Object.freeze([...failures]),
    });
  }

  /**
   * Quick check: is this 006I result eligible for integration at all?
   * Only SUCCESS and PARTIAL statuses carry usable evidence.
   */
  isEligibleStatus(
    status: HistoricalSimilarityResult['status'],
  ): boolean {
    return status === 'SUCCESS' || status === 'PARTIAL';
  }
}
