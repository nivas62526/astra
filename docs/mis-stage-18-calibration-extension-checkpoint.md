# ASTRA MIS — Stage 18 calibration extension checkpoint

## Completed scope

This extension completes the non-live, non-API calibration foundation that can
be implemented safely before a production forecast store exists.

- Added a generic point-in-time forecast/outcome contract.
- Added deterministic Brier-score, expected-calibration-error, reliability-bin,
  and coverage calculations.
- Rejects probabilities outside `[0, 1]`, unresolved outcomes, outcomes not
  yet available at evaluation time, incompatible event/horizon/model sets, and
  future-leakage records.
- Uses `PROVISIONAL` below the configured sample threshold and `CALIBRATED`
  only when the compatible eligible sample threshold is met.
- Reuses no live API, notification, report-delivery, or LLM dependency.

## Deliberate boundaries

The evaluator is ready to consume persisted forecast/outcome records later,
but it does not create storage tables or an API. Those remain intentionally
deferred until the live-update/API architecture is approved.

## Verification

Completed on 2026-10-11:

```powershell
npx jest --runInBand src/market-intelligence/confidence-calibration
npx tsc --noEmit -p tsconfig.build.json
npx jest --runInBand src/market-intelligence
```

Results: 2 calibration suites / 5 tests passed; TypeScript no-output check
passed; Market Intelligence regression passed 72 suites / 1,225 tests.

`npm run build` compiled the source but could not complete its cleanup phase in
this session because Windows denied deletion of the existing generated
`dist/src/knowledge/dto` directory (`EPERM`). This is an environment lock on
the build output, not a TypeScript compilation failure; the no-output type
check validates the source without touching that locked directory.
