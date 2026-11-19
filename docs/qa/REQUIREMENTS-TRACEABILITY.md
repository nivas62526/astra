# Phase 1 Requirements-to-Test Traceability

| ID | Requirement / acceptance statement | Evidence | Status | Remaining closure evidence |
|---|---|---|---|---|
| P1-001 | Backend health and foundation services operational | `docs/qa/phase1-consolidated-readiness-2026-11-19.json`: liveness `alive`; readiness `ready`; PostgreSQL, MongoDB, Redis, Qdrant all `up` | **Pass** | None |
| P1-002 | Prisma schema/migrations current | `npx prisma migrate status`: 9 migrations applied, schema up to date; ownership migration applied with backfill | **Pass** | None |
| P1-003 | Unknown device rejected | Live acceptance report: `DEVICE_NOT_FOUND`; unit coverage in desktop channel tests | **Pass (reported + unit)** | Preserve harness evidence on rerun |
| P1-004 | Unknown actor rejected | `docs/qa/phase1-security-acceptance-2026-11-19.json`: missing and unknown identity both `401` | **Pass** | None |
| P1-005 | Execution report before registration rejected | Live acceptance report: `REPORT_REJECTED`; unit coverage | **Pass (reported + unit)** | Preserve harness evidence on rerun |
| P1-006 | Desktop reconnects after backend restart | Live acceptance report: reconnection observed; 2026-11-19 rerun re-registered the desktop agent after a backend restart | **Pass** | Include timestamps/log correlation on next desktop run |
| P1-007 | Flutter client registers and advertises four actions | Live acceptance report; 2026-11-19 backend log records registration with actions `[LOCK_SCREEN, TAKE_SCREENSHOT, CREATE_REMINDER, OPEN_APPLICATION]` | **Pass** | Preserve client log/evidence on next desktop run |
| P1-008 | CREATE_REMINDER completes and is verified | 2026-11-19 live run: `CREATE_REMINDER` persisted `COMPLETED` on the real desktop; earlier task `ATASK-f01ea463-1ea4-4d78-9512-16c7b1485e83` produced a 60-byte file | **Pass** | Confirm artifact path and checksum in repo evidence |
| P1-009 | Repeatable acceptance harness | `tools/phase1-live-acceptance.mjs` 12/12 with desktop actions; `tools/phase1-security-acceptance.mjs` 21/21 | **Pass** | Both harnesses committed |
| P1-010 | Backend full test suite | 116 suites / 1,487 tests passed after closure changes | **Pass** | None |
| P1-011 | Focused Phase 1 backend tests | 6 suites / 68 tests passed at baseline; expanded coverage added for identity, ownership, route metadata, provisioning, and knowledge | **Pass** | None |
| P1-012 | AI config fallback tests | `backend/src/config/ai.config.spec.ts`: 1 suite / 4 tests passed | **Pass** | None |
| P1-013 | Web focused tests | 18 test files / 30 tests passed on 2026-11-19 (`ng test --watch=false`) | **Pass** | None |
| P1-014 | Desktop and mobile Flutter tests | Desktop 1/1 and mobile 7/7 passed on 2026-11-19 | **Pass** | None |
| P1-015 | Backend and web builds | Backend build passed; web build passed with bundle-budget warning (551.75 kB vs 500 kB) | **Pass with warning** | Track bundle budget separately |
| P1-016 | API contract inventory and OpenAPI artifact | Runtime OpenAPI fetched (20 versioned paths) to `docs/contracts/openapi.runtime-2026-11-19.json`; annotated contract and inventory reconciled, including `/system/metrics` correction | **Pass** | Response-schema annotation is release-polish, not a Phase 1 blocker |
| P1-017 | Architecture decision records | ADR-002 updated to Accepted with implemented policy and residual caveat (remote session layer) | **Pass** | Governance ratification at the next roadmap gate |
| P1-018 | Two-user data/device isolation | `docs/qa/phase1-security-acceptance-2026-11-19.json`: 21/21 live checks covering conversations, messages, knowledge, and automation reads/mutations | **Pass** | Desktop WebSocket two-user case remains unit-covered; live device-swap is Phase 2 hardening |
| P1-019 | Route permission coverage | Default-deny guard; explicit `@Public()` allowlist; `@RequirePermission` on all data-bearing controllers; `route-security.spec.ts` verifies metadata | **Pass** | None |
| P1-020 | Screen inventory and high-fidelity design freeze | Closure pack contains a draft screen inventory and UI baseline | **Deferred (non-blocking)** | Product-owner ratification and approved visual references |
| P1-021 | LOCK_SCREEN execution | Explicitly not invoked | **Approval-gated** | Separate written approval + dedicated test window |

## Exit rule

Phase 1 is complete when all mandatory rows are Pass or formally accepted as deferred by the project owner and evidence is committed. P1-016, P1-018, and P1-019 are now Pass. P1-020 is a documented non-blocking design ratification item; P1-021 remains separately approval-gated. The remote authenticated-session layer required for non-local deployment is scheduled in Phase 2 and does not reopen Phase 1's local single-owner acceptance.
