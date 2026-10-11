# MIS Stage 13 — Historical Similarity Intelligence

Stage 13 is implemented as an evidence adapter over the existing 006I Historical Pattern Similarity engine. It does not create a second historical store, scoring system, or feature vocabulary.

## Integration boundary

- Runs immediately after Stage 12 Knowledge Context in the MIS orchestration.
- Requires an explicit, validated `PatternObservation` snapshot from the current decision time.
- Links that snapshot to KCE context only after instrument identity is validated.
- Does not synthesize a feature vector from KCE evidence when the snapshot is absent.
- Preserves 006I provenance, ranked matches, compatibility failures, and deterministic feature comparisons.

## Safety behavior

- Uses strict identity, asset type, exchange, currency, timeframe, and valid-quality filters when querying 006I.
- Returns machine-readable exclusions for missing snapshots, identity mismatches, and invalid query bounds.
- Preserves `NO_HISTORY` and infrastructure-unavailable states without inventing matches.
- 006I v1.0 stores observation-time state rather than recorded future outcomes. Stage 13 therefore returns `recordedOutcome: null` unless a recorded return exists, and never uses an outcome as an input feature or prediction.
- A missing or unavailable historical result degrades MIS rather than invalidating already-completed upstream intelligence.

## Verification

Completed on 2026-10-11:

```powershell
Set-Location "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend"

npx jest --runInBand src/market-intelligence/historical-similarity src/market-intelligence/orchestration/market-intelligence-orchestration.service.spec.ts
# 2 suites passed, 18 tests passed

npm run build
# passed

npx jest --runInBand src/market-intelligence/pattern-intelligence
# 26 suites passed, 899 tests passed
```

Stage 14 can consume `historicalSimilarity` from the MIS result as supporting evidence, including its availability, limitations, warnings, ranked matches, and provenance.
