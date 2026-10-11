# MIS Stage 15 — Evidence Fusion Engine

Stage 15 is implemented as a deterministic, provenance-aware Evidence Fusion Engine (EFE). It follows Stage 14 Liquidity & Structure and supplies a structured assessment for the later Risk, Scenario, Confidence, Explanation, and Report stages.

## Reused infrastructure and boundary

- EFE reuses the established 006E `EvidenceNormalizer`, `SignalFusionService`, and `ConflictResolutionService` rather than creating a competing decision or confidence engine.
- It adapts actual outputs from regime, technical, fundamental, news, macro, intermarket, sector, KCE, Historical Similarity, and Liquidity/Structure.
- Stage 15 does **not** calculate final confidence, risk, scenarios, a trade recommendation, or a probability of a price move. Those responsibilities remain downstream.

## Implemented controls

- Typed, versioned `EFE-1.0` result contract with original source references, exclusions, dependencies, missing-source records, limitations, and methodology version.
- Explicit direction mappings only where the upstream contract supplies meaning. Fundamental and historical-similarity data are retained as `UNKNOWN` direction when their contracts do not establish a valid directional implication.
- Evidence after `asOf` is excluded. Invalid timestamps are isolated rather than treated as fresh.
- Exact duplicate IDs are removed deterministically.
- Findings sharing a known underlying dependency are represented once, preventing same-candle technical, structure, and liquidity derivatives from multiplying confirmation.
- Source-family aggregation caps an overproducing family before cross-family fusion.
- Bullish and bearish gross totals, directional balance, and unresolved conflicts are all retained. The directional balance is explicitly not confidence or a probability.
- Missing or partial upstream sources degrade the output without inventing bearish, neutral, or positive evidence.

## Verification

Completed on 2026-10-11:

```powershell
Set-Location "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend"

npx jest --runInBand src/market-intelligence/evidence-fusion src/market-intelligence/orchestration/market-intelligence-orchestration.service.spec.ts
# 2 suites passed, 18 tests passed

npm run build
# passed

npx jest --runInBand src/market-intelligence/pattern-intelligence
# 26 suites passed, 899 tests passed
```

Focused scenarios cover bullish and bearish contributions, explicit conflict preservation, exact duplicate removal, same-source dependency limiting, invalid cutoff failure, deterministic input-order behavior, and future-evidence invariance at a historical cutoff.

## Stage status

Stage 15 is marked **done**. Stage 16 can consume `evidenceFusion` from the MIS result without relying on LLM-generated prose or fabricated missing evidence.
