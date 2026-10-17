# ASTRA Groww Browser POC — Stage 08: Integration Decision

> **Status:** Pending — complete Stages 01–07 before filling this document.

---

## Decision Criteria

Fill this section after Stage 07 test results are available.

| Signal | Threshold | Actual (fill after Stage 07) | Decision |
|---|---|---|---|
| Live price confirmed (authenticated) | Required | — | — |
| `VALIDATED` quality rate over 24h | ≥ 80% | — | — |
| `UNVERIFIED` / `DELAYED` rate | ≤ 20% | — | — |
| Selector health (price field found) | ≥ 95% of runs | — | — |
| Consecutive failure stop triggered | 0 occurrences | — | — |
| All Stage 07 tests pass | 100% | — | — |

---

## Kill Condition

> If by Stage 07, we cannot reliably distinguish live vs. delayed prices,
> OR if the VALIDATED rate over 7 days is below 80%,
> we **stop and document the negative result** rather than integrate anyway.

---

## Integration Boundaries (if proceeding)

```
Groww Browser Collector
        │
        ▼  (MarketSnapshot — schemaVersion 1)
Provider Adapter Layer   ← isolates Groww-specific logic
        │
        ▼  (Canonical MarketDataPoint)
Canonical Data Model     ← provider-neutral, ASTRA-typed
        │
        ▼  (validated input only)
Market Intelligence Engine
```

### Rules
- Browser-specific extraction stays **behind the Provider Adapter** boundary.
- `quote.price` and `fundamentals` remain **separate data types** in ASTRA's model.
- **No PostgreSQL / Prisma / frontend connection** until prototype is proven here.
- Any architectural change requires a documented review — no informal code changes.
- The existing frozen architecture documents are **not modified** by this prototype.

---

## What This Approach Provides

| Requirement | Assessment |
|---|---|
| Open Groww automatically | Demonstrated |
| Extract visible stock-page fields | Demonstrated (Suzlon tested) |
| Save historical snapshots | Implemented (Stage 04) |
| Detect stale / delayed quotes | Implemented (Stage 05) |
| Guaranteed real-time quotes | **Not established** |
| Reliable intraday candles / tick history | **Not established** |
| Continuous unattended access | Depends on session stability |
| Automated order execution | **Explicitly outside this prototype** |

---

## Minimum Rate Thresholds (agreed before coding scheduler)

- **Minimum capture interval:** 60 seconds (hard-coded, configurable up to any duration)
- **Default repeat interval:** 120 seconds
- **Kill condition:** 3 consecutive failures → automatic stop

---

## Outcome (fill after Stage 07)

- [ ] Proceed to integration with the Provider Adapter
- [ ] Pause — authenticated live-price access not verified; document limitation
- [ ] Abandon browser approach — use authorized market-data provider

**Decision made by:** _____________  
**Date:** _____________  
**Rationale:** _____________
