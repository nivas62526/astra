import {
  PatternObservation,
  PatternObservationIdentity,
  PatternObservationQuality,
  PatternTechnicalEvidence,
} from './pattern-feature.types';

import { MarketRegimeResult } from '../../market-regime/market-regime-detection.service';

/**
 * Re-export shared 006A observation types that are intentionally used
 * through the 006B snapshot boundary.
 *
 * This keeps the 006B feature folder as the public composition boundary
 * without creating duplicate type definitions.
 */
export type {
  PatternObservation,
  PatternObservationIdentity,
  PatternObservationQuality,
  PatternTechnicalEvidence,
} from './pattern-feature.types';

/**
 * 006B input.
 *
 * This is an observation-time composition only.
 *
 * IMPORTANT:
 * No future candles, forward returns, outcomes, labels, MFE,
 * MAE, or any other future-derived information belongs here.
 */
export interface PatternSnapshotInput {
  readonly identity: PatternObservationIdentity;
  readonly currentPrice: number | null;
  readonly technicalEvidence: PatternTechnicalEvidence;
  readonly marketRegime: MarketRegimeResult;
  readonly quality: PatternObservationQuality;
}

/**
 * 006B builder output.
 *
 * Kept as an explicit alias so later stages can depend on the
 * snapshot-building boundary without coupling themselves directly
 * to the builder implementation.
 */
export type PatternSnapshot = PatternObservation;