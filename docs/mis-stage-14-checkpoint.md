# MIS Stage 14 — Liquidity & Market Structure Intelligence

Stage 14 is implemented as a deterministic, evidence-first Liquidity & Market Structure Engine (LMSE). It runs after Stage 13 Historical Similarity and before the future Evidence Fusion stage.

## Reused infrastructure

- `TechnicalIntelligenceService` supplies support/resistance, market-structure, and volume outputs.
- `FibonacciSwingService` supplies confirmed pivot detection. Stage 14 adds explicit pivot and confirmation timestamps, plus provisional tail candidates.
- Optional Fibonacci intelligence can be supplied as existing output; Stage 14 never calculates a parallel Fibonacci implementation.
- Historical Similarity is contextual. Its absence is retained as a limitation and does not stop candle-based analysis.

## Safety rules

- An `asOf` cutoff filters candles before any Stage 14 analysis. For historical cutoffs, the existing technical coordinator is rerun on the truncated snapshot so later candles cannot leak into support/resistance or structure output.
- Pivots require configured right-side candles before becoming `CONFIRMED`; tail candidates remain `UNCONFIRMED`.
- Closing breaks, wick-only crossings, and cross-and-close-back sweep candidates are distinct. A sweep is explicitly a candle-derived candidate, not proof of institutional or order-book activity.
- Equal highs/lows are potential liquidity areas only. Tick size is used when supplied; otherwise the documented percentage fallback is disclosed.
- Zone provenance declares the shared normalized-candle dependency so a downstream fusion stage does not treat support/resistance and Fibonacci overlap as independent evidence.
- Invalid upstream data fails closed. Missing order book, bid/ask, OI, historical similarity, volume confirmation, tick size, or Fibonacci context is retained as a limitation rather than fabricated.

## Verification

Completed on 2026-10-11:

```powershell
Set-Location "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend"

npx jest --runInBand src/market-intelligence/liquidity-structure src/market-intelligence/orchestration/market-intelligence-orchestration.service.spec.ts
# 2 suites passed, 17 tests passed

npm run build
# passed

npx jest --runInBand src/market-intelligence/pattern-intelligence
# 26 suites passed, 899 tests passed
```

Focused scenarios include confirmation timing, provisional pivots, equal-high liquidity candidates, wick-return sweeps versus closing breakouts, invalid-data failure, MIS Stage 14 order, and the historical-replay property: appending future candles does not change the result at an earlier `asOf` cutoff.

## Current limitation

LMSE currently operates from validated candles and supplied technical/Fibonacci evidence. It deliberately makes no order-book, bid/ask, open-interest, or real resting-liquidity claim until a timestamped provider contract for those inputs is introduced.
