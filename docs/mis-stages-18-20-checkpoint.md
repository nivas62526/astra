# ASTRA MIS — Stages 18–20 checkpoint

## Completion status

Stages 18–20 are complete for the backend Market Intelligence System scope and
execute in the canonical MIS orchestration after Stage 17.

## Stage 18 — Confidence and Calibration Engine

- Produces separate confidence records for freshness, regime, evidence
  interpretation, risk state, and the scenario set.
- Keeps support confidence distinct from event probability.
- Uses `NOT_CALIBRATED` and a `null` probability until ASTRA stores
  point-in-time forecasts with defined later outcomes and held-out evaluation.
- Preserves supporting references, contradictory references, and limitations.

## Stage 19 — Explanation and Reasoning Engine

- Produces only structured, source-validated claims from upstream results.
- Retains contradictions, risk warnings, scenario conditions, and calibration
  limits in the explanation.
- Uses the deterministic fallback now. It invokes no LLM, does not ingest
  untrusted market text as instructions, and cannot fabricate targets,
  probabilities, citations, or evidence.

## Stage 20 — Market Report and Delivery Engine

- Assembles immutable, idempotent, versioned report snapshots in the MIS
  process.
- Verifies request ID and `asOf` compatibility for risk, scenarios,
  confidence, and explanation before combining them.
- Blocks incompatible snapshots and hard-risk blocks; degrades a report when
  confidence, explanation, or another noncritical section is unavailable.
- Records stage versions, hard-risk flags, unresolved conflicts, limitations,
  and report assembly status.

## Deliberate operational boundaries

- Outcome-linked calibration storage and empirical calibration metrics are not
  fabricated. They require future forecast/outcome persistence and evaluation
  policy.
- The explanation is deterministic until the existing approved LLM provider
  abstraction and its privacy/authorization policy are explicitly integrated.
- Stage 20 currently provides the canonical backend report object. HTTP
  publication, client subscriptions, notifications, durable report storage,
  and user-visible Angular/Flutter delivery require their own API, identity,
  persistence, and client-contract work; they are not represented as complete
  merely because an in-memory report was assembled.

## Verification

Completed on 2026-10-11:

```powershell
npx jest --runInBand src/market-intelligence
npm run build
```

The Market Intelligence suite passed 71 suites and 1,222 tests. The backend
build passed.
