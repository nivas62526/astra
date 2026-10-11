import { HistoricalCalibrationService } from './historical-calibration.service';
import {
  HistoricalCalibrationInput,
  HistoricalMatch,
} from './historical-calibration.types';

// ===========================================================================
// 006E-I  Historical Calibration — 22 tests
//
// Categories:
//   No history                (2)
//   Sample size               (3)
//   Similarity                (2)
//   Outcome direction         (3)
//   Regime                    (2)
//   Timeframe                 (2)
//   Agreement / conflict      (2)
//   Calibration limits        (2)
//   Edge / quality            (4)
// ===========================================================================

describe('006E-I Historical Calibration', () => {
  const service = new HistoricalCalibrationService();

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  const makeMatch = (
    overrides: Partial<HistoricalMatch> = {},
  ): HistoricalMatch => ({
    patternId: 'hist-001',
    similarity: 0.80,
    outcomeDirection: 'BULLISH',
    outcomeStrength: 0.70,
    regime: 'TRENDING',
    timeframe: '15m',
    dataQuality: 0.85,
    ...overrides,
  });

  const makeInput = (
    overrides: Partial<HistoricalCalibrationInput> = {},
  ): HistoricalCalibrationInput => ({
    currentDirection: 'BULLISH',
    currentRegime: 'TRENDING',
    currentTimeframe: '15m',
    historicalMatches: [],
    ...overrides,
  });

  const manyMatches = (
    count: number,
    overrides: Partial<HistoricalMatch> = {},
  ): HistoricalMatch[] =>
    Array.from({ length: count }, (_, i) =>
      makeMatch({
        patternId: `hist-${i}`,
        ...overrides,
      }),
    );

  // =========================================================================
  // 1. No history
  // =========================================================================

  it('should return zero influence when no matches exist', () => {
    const result = service.calibrate(makeInput());

    expect(result.sampleSize).toBe(0);
    expect(result.qualifiedSampleSize).toBe(0);
    expect(result.calibrationInfluence).toBe(0);
    expect(result.historicalAgreement).toBe(0.5);
  });

  it('should return zero influence when all matches are below quality/similarity threshold', () => {
    const result = service.calibrate(
      makeInput({
        historicalMatches: [
          makeMatch({ similarity: 0.10, dataQuality: 0.05 }),
          makeMatch({ similarity: 0.05, dataQuality: 0.10 }),
        ],
      }),
    );

    expect(result.qualifiedSampleSize).toBe(0);
    expect(result.calibrationInfluence).toBe(0);
  });

  // =========================================================================
  // 2. Sample size
  // =========================================================================

  it('should produce very weak calibration with only 1 match', () => {
    const result = service.calibrate(
      makeInput({
        historicalMatches: [makeMatch()],
      }),
    );

    expect(result.qualifiedSampleSize).toBe(1);
    expect(result.calibrationInfluence).toBeLessThan(0.10);
  });

  it('should produce stronger calibration with many high-quality matches', () => {
    const few = service.calibrate(
      makeInput({ historicalMatches: manyMatches(3) }),
    );

    const many = service.calibrate(
      makeInput({ historicalMatches: manyMatches(20) }),
    );

    expect(many.calibrationInfluence).toBeGreaterThan(
      few.calibrationInfluence,
    );
  });

  it('should cap calibration influence at maximum threshold', () => {
    const result = service.calibrate(
      makeInput({
        historicalMatches: manyMatches(50, {
          similarity: 0.99,
          dataQuality: 0.99,
          outcomeStrength: 0.99,
        }),
      }),
    );

    expect(result.calibrationInfluence).toBeLessThanOrEqual(0.60);
  });

  // =========================================================================
  // 3. Similarity
  // =========================================================================

  it('should filter out low-similarity matches', () => {
    const result = service.calibrate(
      makeInput({
        historicalMatches: [
          makeMatch({ patternId: 'a', similarity: 0.80 }),
          makeMatch({ patternId: 'b', similarity: 0.10 }),
          makeMatch({ patternId: 'c', similarity: 0.05 }),
        ],
      }),
    );

    expect(result.sampleSize).toBe(3);
    expect(result.qualifiedSampleSize).toBe(1);
  });

  it('should weight high-similarity matches more heavily', () => {
    const lowSim = service.calibrate(
      makeInput({
        historicalMatches: manyMatches(10, { similarity: 0.35 }),
      }),
    );

    const highSim = service.calibrate(
      makeInput({
        historicalMatches: manyMatches(10, { similarity: 0.95 }),
      }),
    );

    expect(highSim.historicalReliability).toBeGreaterThan(
      lowSim.historicalReliability,
    );
  });

  // =========================================================================
  // 4. Outcome direction
  // =========================================================================

  it('should report high agreement when historical outcomes match current direction', () => {
    const result = service.calibrate(
      makeInput({
        currentDirection: 'BULLISH',
        historicalMatches: manyMatches(10, {
          outcomeDirection: 'BULLISH',
        }),
      }),
    );

    expect(result.historicalAgreement).toBeGreaterThan(0.7);
    expect(result.agreesWithCurrent).toBe(true);
  });

  it('should report low agreement when historical outcomes oppose current direction', () => {
    const result = service.calibrate(
      makeInput({
        currentDirection: 'BULLISH',
        historicalMatches: manyMatches(10, {
          outcomeDirection: 'BEARISH',
        }),
      }),
    );

    expect(result.historicalAgreement).toBeLessThan(0.3);
    expect(result.agreesWithCurrent).toBe(false);
  });

  it('should calculate high consistency when outcomes are uniform', () => {
    const result = service.calibrate(
      makeInput({
        historicalMatches: manyMatches(10, {
          outcomeDirection: 'BULLISH',
        }),
      }),
    );

    expect(result.outcomeConsistency).toBeGreaterThan(0.8);
  });

  // =========================================================================
  // 5. Regime
  // =========================================================================

  it('should produce high regime compatibility when regimes match', () => {
    const result = service.calibrate(
      makeInput({
        currentRegime: 'TRENDING',
        historicalMatches: manyMatches(10, { regime: 'TRENDING' }),
      }),
    );

    expect(result.regimeCompatibility).toBe(1);
  });

  it('should reduce influence when regimes do not match', () => {
    const matching = service.calibrate(
      makeInput({
        currentRegime: 'TRENDING',
        historicalMatches: manyMatches(10, { regime: 'TRENDING' }),
      }),
    );

    const mismatched = service.calibrate(
      makeInput({
        currentRegime: 'TRENDING',
        historicalMatches: manyMatches(10, { regime: 'VOLATILE' }),
      }),
    );

    expect(mismatched.regimeCompatibility).toBe(0);
    expect(mismatched.calibrationInfluence).toBeLessThan(
      matching.calibrationInfluence,
    );
  });

  // =========================================================================
  // 6. Timeframe
  // =========================================================================

  it('should produce high timeframe compatibility when timeframes match', () => {
    const result = service.calibrate(
      makeInput({
        currentTimeframe: '15m',
        historicalMatches: manyMatches(10, { timeframe: '15m' }),
      }),
    );

    expect(result.timeframeCompatibility).toBe(1);
  });

  it('should reduce timeframe compatibility when timeframes differ', () => {
    const result = service.calibrate(
      makeInput({
        currentTimeframe: '15m',
        historicalMatches: manyMatches(10, { timeframe: '1D' }),
      }),
    );

    expect(result.timeframeCompatibility).toBe(0);
  });

  // =========================================================================
  // 7. Agreement / conflict — historical NEVER overrides current
  // =========================================================================

  it('should NOT flip agreesWithCurrent to true when majority is opposing', () => {
    const result = service.calibrate(
      makeInput({
        currentDirection: 'BEARISH',
        historicalMatches: [
          ...manyMatches(8, { outcomeDirection: 'BULLISH' }),
          ...manyMatches(2, {
            outcomeDirection: 'BEARISH',
            patternId: 'bear',
          }),
        ].map((m, i) => ({ ...m, patternId: `p-${i}` })),
      }),
    );

    // Historical says bullish, current says bearish
    expect(result.agreesWithCurrent).toBe(false);
    // But calibration influence is still bounded — it can NOT override
    expect(result.calibrationInfluence).toBeLessThanOrEqual(0.60);
  });

  it('should preserve disagreement without attempting direction override', () => {
    const result = service.calibrate(
      makeInput({
        currentDirection: 'BULLISH',
        historicalMatches: manyMatches(15, {
          outcomeDirection: 'BEARISH',
        }),
      }),
    );

    // The result reports disagreement but does not modify direction
    expect(result.agreesWithCurrent).toBe(false);
    expect(result).not.toHaveProperty('overrideDirection');
    expect(result).not.toHaveProperty('newDirection');
  });

  // =========================================================================
  // 8. Calibration limits
  // =========================================================================

  it('should never exceed MAX_CALIBRATION_INFLUENCE regardless of input quality', () => {
    const result = service.calibrate(
      makeInput({
        historicalMatches: manyMatches(100, {
          similarity: 1,
          dataQuality: 1,
          outcomeStrength: 1,
        }),
      }),
    );

    expect(result.calibrationInfluence).toBeLessThanOrEqual(0.60);
  });

  it('should apply sample-size gate for fewer than 5 matches', () => {
    const belowGate = service.calibrate(
      makeInput({ historicalMatches: manyMatches(4) }),
    );

    const aboveGate = service.calibrate(
      makeInput({ historicalMatches: manyMatches(6) }),
    );

    expect(aboveGate.calibrationInfluence).toBeGreaterThan(
      belowGate.calibrationInfluence,
    );
  });

  // =========================================================================
  // 9. Edge / quality
  // =========================================================================

  it('should handle NaN/Infinity in match fields safely', () => {
    const result = service.calibrate(
      makeInput({
        historicalMatches: [
          makeMatch({
            similarity: NaN,
            dataQuality: Infinity,
            outcomeStrength: -Infinity,
          }),
        ],
      }),
    );

    expect(Number.isFinite(result.calibrationInfluence)).toBe(true);
    expect(Number.isFinite(result.historicalAgreement)).toBe(true);
    expect(Number.isNaN(result.calibrationInfluence)).toBe(false);
  });

  it('should produce immutable output', () => {
    const result = service.calibrate(
      makeInput({ historicalMatches: manyMatches(5) }),
    );

    expect(() => {
      (result as any).calibrationInfluence = 999;
    }).toThrow();

    expect(() => {
      (result.factors as any).push('hack');
    }).toThrow();
  });

  it('should produce deterministic output for identical inputs', () => {
    const input = makeInput({ historicalMatches: manyMatches(10) });
    const r1 = service.calibrate(input);
    const r2 = service.calibrate(input);

    expect(r1.calibrationInfluence).toBe(r2.calibrationInfluence);
    expect(r1.historicalAgreement).toBe(r2.historicalAgreement);
    expect(r1.outcomeConsistency).toBe(r2.outcomeConsistency);
  });

  it('should clamp all scores to [0, 1]', () => {
    const result = service.calibrate(
      makeInput({ historicalMatches: manyMatches(10) }),
    );

    expect(result.historicalAgreement).toBeGreaterThanOrEqual(0);
    expect(result.historicalAgreement).toBeLessThanOrEqual(1);
    expect(result.outcomeConsistency).toBeGreaterThanOrEqual(0);
    expect(result.outcomeConsistency).toBeLessThanOrEqual(1);
    expect(result.calibrationInfluence).toBeGreaterThanOrEqual(0);
    expect(result.calibrationInfluence).toBeLessThanOrEqual(1);
    expect(result.historicalReliability).toBeGreaterThanOrEqual(0);
    expect(result.historicalReliability).toBeLessThanOrEqual(1);
    expect(result.regimeCompatibility).toBeGreaterThanOrEqual(0);
    expect(result.regimeCompatibility).toBeLessThanOrEqual(1);
    expect(result.timeframeCompatibility).toBeGreaterThanOrEqual(0);
    expect(result.timeframeCompatibility).toBeLessThanOrEqual(1);
  });
});
