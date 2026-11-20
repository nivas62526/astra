# ASTRA Work Report — 2026-11-19

**Prepared by:** OpenCode agent  
**Repository:** `C:\ASTRA-MIGRATION-RECEIVED\ASTRA`  
**Branch:** `dev`  
**Phase 1 closure commit:** `61ea6c04609d2c618296831ad93db569ae25a995`  
**Overall outcome:** Phase 1 remains closed for the local single-owner deployment. A second implementation pass on 2026-11-19 delivered the local Phase 2 authenticated-session layer, Phase 4 owner-scoped RAG, Phase 7 pairing (backend and mobile client), Phase 9 synthetic market foundation, Phase 11 paper-only decision/risk engine, Phase 13 market-workspace integration, and a **26/26 Phase 14 end-to-end acceptance run**. Phase 12 live Groww execution, a live market feed, physical Android acceptance, vision/gesture work, and the full premium-UI/release gate remain blocked or incomplete.

---

## 1. Objective of this pass

1. Finish Phase 1 by closing the contract, route-security, and two-user isolation gaps identified in the supplied Phase 1 audit.
2. Re-run the acceptance evidence against the real backend and the real Windows desktop agent.
3. Preserve existing work; do not reset databases, delete user data, change credentials, or expose secrets.
4. Keep `LOCK_SCREEN` and Groww live execution untouched unless separately approved.
5. Record what was actually done and what was not done.
6. In a second pass, implement and evidence the feasible Phase 2–14 items, and report external blockers without fabricating them.

---

## 2. What was completed

### 2.1 Identity and authorization code

- Implemented **default-deny** `IdentityGuard`:
  - missing, unknown, inactive, or soft-deleted identities receive `401`;
  - non-HTTP contexts (WebSocket gateways) are excluded from HTTP header parsing;
  - added `@Public()` and an explicit allowlist for:
    - `GET /api/v1/health`, `/health/live`, `/health/ready`;
    - `GET /` (root hello);
    - `GET /api/v1/system/metrics`.
- Enforced route permissions on every data-bearing controller group:
  - `conversation:READ/WRITE` for conversations and messages;
  - `knowledge:READ/WRITE` for knowledge sources and documents;
  - `jarvis:WRITE` for turns, action previews, device registration, TTS, and transcription;
  - `automation:AUTOMATE` for the full automation task lifecycle.
- Added actor propagation via `@RequestActor()` and request-context actor binding.

### 2.2 Ownership and data boundaries

- Added `ownerUeid` to `Conversation` and `KnowledgeSource`, with User relations, indexes, and foreign keys.
- Created and applied migration `20261119105411_add_owner_boundaries`:
  - nullable owner columns;
  - backfill of legacy local rows to the first active user;
  - indexes and foreign keys;
  - regenerated Prisma client.
- Enforced ownership in services, not only decorators:
  - conversation and message reads/writes require the parent conversation owner;
  - knowledge document reads/writes require the source owner;
  - cross-user conversation/knowledge access returns `404` to avoid existence disclosure;
  - automation read, approve, reject, and cancel require `actorUeid` ownership and return `403`;
  - JARVIS conversation creation, message writes, and context assembly carry the authenticated actor.
- Extended development provisioning from two to six Phase 1 permissions.

### 2.3 Tests and harnesses

- Added or updated unit tests for:
  - identity guard default-deny/public/non-HTTP behavior;
  - route-security metadata for public routes and permissions;
  - conversation, message, and knowledge ownership;
  - JARVIS actor propagation and bounded context;
  - automation non-owner denial;
  - development provisioner permissions.
- Added `tools/phase1-security-acceptance.mjs` (repeatable two-user isolation harness).
- Preserved `tools/phase1-live-acceptance.mjs` (repeatable desktop/automation harness).

### 2.4 Contracts and documentation

- Fetched the **runtime OpenAPI** document from the live backend to `docs/contracts/openapi.runtime-2026-11-19.json` (20 versioned paths).
- Rewrote `docs/contracts/openapi.yaml` and `docs/contracts/API-CONTRACT-INVENTORY.md` using runtime-confirmed paths, permissions, ownership rules, request DTOs, and public policy.
- Corrected the stale `/metrics` claim to the implemented `/system/metrics`.
- Copied the supplied closure-pack artifacts into `docs/adr/`, `docs/contracts/`, `docs/qa/`, and `docs/ui/`.
- Updated ADR-002 to **Accepted** for the local single-owner deployment, with the remote session/token layer deferred to Phase 2.
- Updated Phase 1 acceptance status and requirements-to-test traceability with current evidence.
- Updated the Phase 1 audit report with a 2026-11-19 closure update.

### 2.5 Verification actually run in this session

| Check | Result | Evidence |
|---|---|---|
| Backend production build | Passed | `npm run build` |
| Backend full Jest suite | **116 suites / 1,487 tests passed** | Jest output |
| Two-user live security acceptance | **21/21 passed** | `docs/qa/phase1-security-acceptance-2026-11-19.json` |
| Live desktop acceptance with `--desktop-actions` | **12/12 passed** | `docs/qa/phase1-live-acceptance-2026-11-19.json` |
| Web unit tests | **18 files / 30 tests passed** | `ng test --watch=false` |
| Desktop Flutter tests | **1/1 passed** | `flutter test` |
| Mobile Flutter tests | **7/7 passed** | `flutter test` |
| Web production build | Passed with budget warning (551.75 kB vs 500 kB) | `ng build` |
| Foundation readiness | `ready`; PostgreSQL, MongoDB, Redis, Qdrant all `up` | `docs/qa/phase1-consolidated-readiness-2026-11-19.json` |
| Prisma migrations | 9 applied; schema up to date | `prisma migrate status` |

These results are from the Phase 1 first pass. The second-pass results are in Section 8.4; the web bundle warning recorded above was resolved in the second pass.

### 2.6 Live acceptance performed on the real desktop

The 12/12 run verified:

1. backend readiness with all foundation services up;
2. unauthenticated protected endpoints return `401`;
3. unsupported automation actions are rejected;
4. JARVIS action preview remains non-executing and allowlisted;
5. `CREATE_REMINDER` executed and persisted `COMPLETED`;
6. a completed task cannot be approved twice;
7. rejection moves a pending task to `REJECTED`;
8. cancellation moves a pending task to `CANCELLED`;
9. an unavailable target device fails honestly;
10. WebSocket rejects an unknown device, unknown actor, and unregistered execution report;
11. `OPEN_APPLICATION` launched an allowlisted application;
12. `TAKE_SCREENSHOT` produced a readable PNG.

`LOCK_SCREEN` was **not** invoked.

### 2.7 Environment work

- Started Docker Desktop and the foundation containers:
  - `astra-postgres-1` (host `5433`, healthy);
  - `astra-redis-1` (host `6379`, healthy);
  - `astra-mongodb-1` (host `27017`, healthy);
  - `astra-qdrant-1` (host `6333/6334`).
- Ran the test backend on port `3100` in the first pass; the user-owned backend on port `3000` was not stopped or modified during that pass. The second pass restarted the local port `3000` backend to load the Phase 2-14 build (Section 7).
- Rebuilt the Windows desktop agent with the current acceptance identity/device and verified registration with all four advertised actions.

---

## 3. Evidence index

| Artifact | Purpose |
|---|---|
| `docs/qa/phase1-security-acceptance-2026-11-19.json` | 21/21 two-user live isolation checks |
| `docs/qa/phase1-live-acceptance-2026-11-19.json` | 12/12 live desktop and automation checks |
| `docs/qa/phase1-live-acceptance-2026-11-18.json` | Earlier baseline live acceptance evidence |
| `docs/qa/phase1-consolidated-readiness-2026-11-19.json` | Foundation container and readiness snapshot |
| `docs/qa/PHASE-1-ACCEPTANCE-STATUS.md` | Consolidated Phase 1 closure status |
| `docs/qa/REQUIREMENTS-TRACEABILITY.md` | Requirement-to-evidence matrix |
| `docs/contracts/openapi.runtime-2026-11-19.json` | Runtime OpenAPI fetched from `/api/docs-json` |
| `docs/contracts/openapi.yaml` | Annotated Phase 1 contract |
| `docs/contracts/API-CONTRACT-INVENTORY.md` | Route, permission, ownership, and DTO inventory |
| `docs/adr/ADR-002-identity-and-authorization-boundary.md` | Accepted identity/authorization decision |
| `docs/phase-1-contract-and-security-audit-2026-11-16.md` | Audit history and closure update |
| `tools/phase1-security-acceptance.mjs` | Repeatable two-user security harness |
| `tools/phase1-live-acceptance.mjs` | Repeatable live desktop/automation harness |
| `docs/qa/phase14-e2e-acceptance-2026-11-19.json` | 26/26 Phase 14 end-to-end acceptance evidence |
| `backend/scripts/phase14-e2e.mjs` | Repeatable Phase 14 HTTP acceptance harness |

---

## 4. What was NOT done

### 4.1 Deliberately not done / approval-gated

1. **`LOCK_SCREEN` execution.** Never invoked. It remains in the action allowlist but requires separate written approval and a dedicated test window.
2. **Groww live trading.** No Groww credentials were used, no orders were placed, and no live broker integration was enabled. This remains blocked pending authoritative broker/exchange compliance and feasibility confirmation.
3. **Database reset or destructive migration.** No data was deleted or reset. The ownership migration added nullable columns and backfilled existing rows.
4. **Credential changes or secret exposure.** No provider keys, `.env` values, Groww credentials, or OTPs were printed to source, logs, or reports.
5. **Push to remote.** Neither pass pushed anything; both commits were local only.

### 4.2 Blocked by external dependencies

1. **Phase 12 — Groww live execution.** Blocked by required compliance confirmation.
2. **Phase 7 — physical Android acceptance.** No real Android phone was available. The pairing backend and mobile client are now implemented (Section 8); only physical-device acceptance is blocked.
3. **Phase 9 — live market data.** No real market-data provider/feed is configured. A synthetic adapter and API are now implemented (Section 8); live verification cannot be fabricated.
4. **UI design freeze ratification.** The closure pack contains a draft inventory; product-owner approval and approved visual references are still required.

### 4.3 Remaining roadmap work after the Phase 2–14 pass

The second pass implemented the local items recorded in Section 8. The following items remain open:

- **Phase 2:** remote/non-local deployment hardening, backend survivability across foundation-dependency loss, and bearer-session integration across every client surface.
- **Phase 3:** fresh live JARVIS/FRIDAY provider acceptance; the local Phase 1 live acceptance remains the current live evidence.
- **Phase 5:** production voice-runtime acceptance against real microphones and providers.
- **Phase 6:** desktop-agent expansion beyond the four reviewed actions.
- **Phase 7:** physical Android device acceptance.
- **Phase 8:** vision and gesture interaction.
- **Phase 9:** a configured real market-data feed and live-feed verification.
- **Phase 10:** additional quantitative models beyond the existing orchestrated engine.
- **Phase 12:** Groww live execution, which remains compliance-gated.
- **Phase 13:** full premium visual implementation and design-freeze ratification across all pages.
- **Phase 14:** release-candidate rollback/recovery drill, CI wiring for the acceptance harnesses, and complete OpenAPI response-schema annotations.

### 4.4 Known issues and residual risks

1. **Development header identity is still enabled in development.** DB-backed bearer sessions now exist, but `x-astra-user-ueid` remains available when `ASTRA_ALLOW_HEADER_IDENTITY=true` (the development default). Any non-local deployment must set it to `false` and use bearer sessions only.
2. **Desktop WebSocket two-user isolation is unit-covered but not live-tested with two simultaneous real devices.** The live two-user suite covers HTTP resources and automation ownership.
3. **Backend process did not survive a Docker Desktop interruption during this session.** Docker stopped, the `3100` backend exited without a recorded fatal error, and both had to be restarted. All suites passed afterwards. Root cause was not determined; resilience to foundation-dependency loss is a Phase 2 hardening item.
4. **Web build budget warning resolved.** Lazy route loading reduced the initial production bundle from 551.75 kB to **331.18 kB**; the build now passes without the 500 kB warning.
5. **Runtime OpenAPI has paths and request bodies but not complete response schemas.** Release-polish item, not a Phase 1 blocker.
6. **Desktop acceptance depends on a locally built Windows agent.** The agent must be rebuilt with the correct `ASTRA_USER_UEID`, `ASTRA_DEVICE_UEID`, `ASTRA_API_BASE_URL`, and `ASTRA_WS_BASE_URL` values for the target backend.

---

## 5. Master roadmap status snapshot

| Phase | Status after the Phase 2–14 pass |
|---|---|
| Phase 0 — baseline audit | Completed earlier; baseline artifacts committed. |
| Phase 1 — runtime foundation, contract, and security | **Closed** for the local single-owner deployment, with documented deferrals (`LOCK_SCREEN`, UI ratification). |
| Phase 2 — core identity, orchestration, and event foundation | **Partial / local complete.** DB-backed bearer sessions, scrypt credentials, revocation, and gated development-header identity are implemented and tested. Remote deployment hardening and foundation-loss survivability remain open. |
| Phase 3 — JARVIS/FRIDAY live acceptance | **Not re-run in this pass.** The local Phase 1 live acceptance remains the evidence; JARVIS knowledge grounding is unit-covered. |
| Phase 4 — Personal AI, memory, KCE, and RAG | **Local complete.** Owner-scoped ingest/search, deterministic `local-hash-v1` embeddings, citations/grounding, and cross-owner denial are implemented and tested. This is not a semantic transformer embedding implementation. |
| Phase 5 — production voice runtime | **Not verified in this pass.** Existing voice coverage remains; no new production microphone/provider acceptance. |
| Phase 6 — whole-Windows desktop agent | **Not expanded in this pass.** The four reviewed actions and the Phase 1 live acceptance remain current. |
| Phase 7 — mobile companion and secure pairing | **Backend and mobile client complete; physical acceptance blocked.** Pairing codes are single-use, five-minute, hashed at rest, and issue device-bound sessions. Flutter tests and the end-to-end harness pass; no real phone was available. |
| Phase 8 — vision and gesture interaction | **Not implemented in this pass.** No evidence is claimed. |
| Phase 9 — market data foundation | **Synthetic foundation complete; live feed blocked.** Nine instruments, deterministic candles, quality checks, and explicit `SYNTHETIC_FIXTURE` disclosure are exposed through the API. No live provider/feed is configured. |
| Phase 10 — quantitative and market intelligence engine | **Existing engine reused and exposed.** The orchestrated analysis endpoint runs 20 stages and reports `DEGRADED` when external evidence is absent rather than fabricating it. No new quantitative model was added. |
| Phase 11 — JARVIS decision / FRIDAY validation / risk engine | **Paper mode complete; live execution blocked.** Proposals are persisted and evaluated by deterministic `TRADE-RISK-1.0`; `execution.enabled=false`, `ordersPlaced=0`, and `LIVE` is always rejected. |
| Phase 12 — Groww feasibility, secure session, and UI execution | **Blocked.** No Groww credentials, OTP handling, broker session, or order path was touched; authoritative compliance/feasibility confirmation is still required. |
| Phase 13 — unified Angular workspace and premium visual implementation | **Partial.** The market workspace is wired to the real API, routes are lazy-loaded, and the bundle budget is resolved. Full premium visual implementation and design-freeze ratification remain open. |
| Phase 14 — system integration, security, reliability, and release | **Partial.** The new end-to-end harness passes 26/26 and all suites/builds pass. The release-candidate rollback/recovery drill, CI wiring, and complete response-schema annotations remain open. |

> The phase matrix distinguishes real local implementation from simulations and external blockers. A phase is not marked complete where live/provider/hardware evidence is still missing.

---

## 6. How to reproduce the Phase 1 evidence

```powershell
# Backend
cd C:\ASTRA-MIGRATION-RECEIVED\ASTRA\backend
npm.cmd run build
npm.cmd test -- --runInBand

# Runtime OpenAPI (with backend on 3100)
Invoke-WebRequest 'http://127.0.0.1:3100/api/docs-json' -OutFile '..\docs\contracts\openapi.runtime-2026-11-19.json'

# Two-user security acceptance
cd C:\ASTRA-MIGRATION-RECEIVED\ASTRA
node tools/phase1-security-acceptance.mjs `
  --owner USR-962b31f8-c62e-4905-b86a-cf9b23fea55b `
  --intruder USR-6007f236-6348-40fe-9e61-b6cb6092e8e1 `
  --output docs/qa/phase1-security-acceptance-2026-11-19.json

# Live desktop acceptance (desktop agent must be registered)
node tools/phase1-live-acceptance.mjs `
  --actor USR-DIVYA-ASTRA-001 `
  --device JDEV-680ba494-7e95-45c2-ab06-90efe8c76318 `
  --base-url http://127.0.0.1:3100/api/v1 `
  --ws-url ws://127.0.0.1:3100/ws/automation `
  --desktop-actions `
  --output docs/qa/phase1-live-acceptance-2026-11-19.json

# Frontend and clients
cd frontend\web; npm.cmd test -- --watch=false; npm.cmd run build
cd ..\..\desktop\app; flutter test
cd ..\..\mobile\app; flutter test
```

---

## 7. Repository state and handoff

- Phase 1 closure commit (local): `61ea6c04609d2c618296831ad93db569ae25a995`
- Phase 2–14 implementation commit (local): `2811aa00a310f3e4649538eba309f52530bb6586`.
- Branch is `dev`, ahead of `origin/dev`; nothing was pushed.
- During the Phase 2–14 pass the local backend on port `3000` was restarted to load the new build. No database reset or destructive migration was performed.
- The additive Prisma migration `20261119131547_phase2_sessions_pairing_proposals` is applied; all 10 migrations are recorded as finished.
- No provider keys, `.env` values, Groww credentials, OTPs, bearer tokens, or pairing codes were committed or written into evidence.
- Acceptance credentials were provisioned locally as scrypt hashes through the confirmation-gated CLI. The plaintext passwords were generated in-process, supplied only through environment variables, and were not recorded.
- `LOCK_SCREEN` was not invoked. No Groww order path was enabled.
- Next recommended action: review the local Phase 2–14 commit, set `ASTRA_ALLOW_HEADER_IDENTITY=false` before any non-local deployment, then address the external blockers in Section 8.5.

---

## 8. Phase 2–14 implementation pass (second pass, 2026-11-19)

### 8.1 Scope and method

This pass followed the master roadmap phases 2–14 but did not fabricate external evidence. It reused the existing deep market-intelligence engine, the Phase 1 ownership/security work, and the existing desktop/mobile foundations, then added the missing HTTP surfaces, persistence, clients, and acceptance checks.

Rules applied throughout:

- no database reset and no destructive migration;
- no provider keys, `.env` values, Groww credentials, OTPs, bearer tokens, or pairing codes in source, logs, or reports;
- `LOCK_SCREEN` was never invoked;
- no Groww order path was enabled;
- no push to the remote.

### 8.2 What was implemented

#### Phase 2 — authenticated sessions and identity foundation

- Added `UserCredential`, `AuthSession`, `DevicePairing`, and `TradeProposal` models and applied the additive migration `20261119131547_phase2_sessions_pairing_proposals`.
- Passwords are stored as scrypt hashes (`N=16384`, `r=8`, `p=1`) with per-credential salts. Session tokens are random `ast_…` values stored only as SHA-256 hashes.
- Sessions have a configurable TTL (default 720 minutes), `lastUsedAt` tracking, explicit revocation, and device-scoped revocation.
- `IdentityGuard` now resolves a bearer token first; the development `x-astra-user-ueid` path remains only when `ASTRA_ALLOW_HEADER_IDENTITY=true` (default in development, forced off in production).
- New routes: `POST /api/v1/auth/sessions`, `GET /api/v1/auth/me`, `POST /api/v1/auth/sessions/revoke`.
- Added the confirmation-gated `provision:credentials` CLI. The password is read from an environment variable, never from argv, and is stored only as a hash.
- Authentication, revocation, invalid-password, missing-token, malformed-token, and development-header behavior are covered by unit tests and the Phase 14 harness.

Still open for Phase 2: remote/non-local deployment hardening, backend survivability across foundation-dependency loss, and bearer-session integration on every client surface.

#### Phase 3 — JARVIS/FRIDAY live acceptance

No new live provider acceptance was run in this pass. The existing local JARVIS/FRIDAY behavior and the Phase 1 live acceptance remain the current evidence. JARVIS knowledge grounding and citation behavior added under Phase 4 are unit-covered; they were not re-tested against a paid external model provider. Phase 3 is therefore **not claimed complete**.

#### Phase 4 — Personal AI, memory, KCE, and RAG

- Added `LocalEmbeddingService` with the explicit provider label `local-hash-v1`. This is a deterministic hashed-lexical representation, **not** a semantic transformer embedding model.
- Added deterministic chunking, ingest, search, status, and chunk-deletion paths. Vectors are stored in Qdrant with `ownerUeid`, `documentUeid`, `sourceUeid`, and `chunkUeid` payloads.
- Retrieval applies an owner filter in Qdrant and re-checks ownership in PostgreSQL before returning content. Cross-owner document reads return `404`.
- JARVIS now retrieves owner-scoped excerpts, injects cited context, and returns `grounding` and `citations` plus an explicit availability limitation when retrieval is unavailable.
- Covered by embedding/chunking/knowledge unit tests and by the Phase 14 ingest, owner-retrieval, and cross-owner denial checks.

#### Phase 5 — production voice runtime

Not changed or re-verified in this pass. Existing voice tests remain in the full suite; no real-microphone or production-provider acceptance is claimed.

#### Phase 6 — whole-Windows desktop agent

Not expanded in this pass. The existing four reviewed actions (`OPEN_APPLICATION`, `CREATE_REMINDER`, `TAKE_SCREENSHOT`, `LOCK_SCREEN`) and the Phase 1 live acceptance remain current. `LOCK_SCREEN` was not invoked.

#### Phase 7 — mobile companion and secure pairing

- Added pairing-code creation and claim endpoints:
  - eight-character high-entropy code, stored only as SHA-256;
  - five-minute TTL, single use, attempt counting;
  - claim registers the device and issues a device-bound bearer session;
  - owner-scoped device listing and revocation; revocation invalidates the device's sessions.
- Added the Android pairing API client, in-memory session store, pairing dialog, settings status, and bearer-header integration in `JarvisApiClient`.
- Added Flutter tests for pairing success, malformed/short codes, backend rejection without session storage, and bearer-header selection.
- Phase 14 exercises create, claim, owner binding, replay rejection, device listing, and revocation.

Blocked: physical Android acceptance. No real phone was available; only Flutter unit/widget tests and HTTP-level pairing acceptance were possible.

#### Phase 8 — vision and gesture interaction

Not implemented in this pass. No vision/gesture evidence is claimed.

#### Phase 9 — market data foundation

- Added `SyntheticMarketDataAdapter` with provider name `synthetic-fixture-v1` and nine instruments across NSE/BSE.
- Candles are deterministic, validated for OHLC invariants, and returned with `fetchedAt` and source metadata.
- Added API routes for instruments, feed status, snapshots, orchestrated analysis, risk policy, and proposals.
- Every market response labels the data as `SYNTHETIC_FIXTURE` and reports `liveFeedConfigured: false`; the limitation text states that the quotes are not live NSE/BSE data.
- Phase 14 confirms 60 candles, quality score 100, the synthetic source label, and the explicit limitation.

Blocked: a configured real market-data feed and live-feed verification. No live provider was available and no live response was fabricated.

#### Phase 10 — quantitative and market intelligence engine

The existing deep engine was reused rather than rebuilt. The HTTP orchestration exposes 20 stages, including data acquisition, quality, regime, technical, fundamental, news, macro, intermarket, sector, knowledge context, historical similarity, liquidity/structure, evidence fusion, risk, scenarios, confidence, explanation, and report assembly. When external evidence is absent, the result is honestly `DEGRADED` with zero failed stages; no missing evidence is invented.

No new quantitative model was added in this pass.

#### Phase 11 — JARVIS decision / FRIDAY validation / risk engine

- Added persisted trade proposals and the deterministic `TRADE-RISK-1.0` policy:
  - positive prices and correct stop/target direction;
  - integer quantity within bounds;
  - maximum loss at or below INR 5,000 per trade (configurable);
  - reward-to-risk ratio at least 1.5;
  - confidence floor and market-data quality threshold;
  - source freshness at most 15 minutes;
  - duplicate prevention within 10 minutes;
  - FRIDAY trend alignment;
  - market-hours warning for paper mode;
  - hard `LIVE` rejection.
- Every decision returns `executionEnabled: false`, `broker: GROWW`, and `ordersPlaced: 0`. The stored proposal records the risk score, level, checks, blocking reasons, warnings, and expiry.
- Phase 14 covers a validated PAPER proposal, duplicate rejection, LIVE rejection, stale-data rejection, cross-owner isolation, and the published policy.

Blocked: live broker execution. Phase 12 remains compliance-gated.

#### Phase 12 — Groww feasibility, secure session, and UI execution

**Blocked.** No Groww credentials were used, no broker session was established, no OTP handling was implemented, and no order was placed. The code path remains paper-only and always returns `ordersPlaced: 0`. Authoritative broker/exchange compliance and feasibility confirmation is still required.

#### Phase 13 — unified Angular workspace and premium visual implementation

- Added a typed `MarketService` that supports bearer sessions and the development header, unwraps the API envelope, and normalizes errors.
- Replaced the static market page with a data-driven workspace: instrument selector, snapshot metrics, SVG chart, analysis panels, risk policy, proposal form, decision checks, and proposal history.
- Added explicit synthetic-data disclosure so the page never claims a live feed.
- Converted routed pages to lazy `loadComponent` imports. The production initial bundle dropped from 551.75 kB to **331.18 kB**, removing the 500 kB budget warning.
- Web tests: 19 files / 35 tests passed. Production build passed.

Still open: full premium visual implementation and design-freeze ratification across all pages.

#### Phase 14 — system integration, security, reliability, and release

- Added `backend/scripts/phase14-e2e.mjs`, a repeatable HTTP acceptance harness that never prints passwords, tokens, or pairing codes.
- The harness passed **26/26** checks against the real local backend.
- It covers health/readiness, login, bearer identity, invalid credentials, revocation, gated development-header identity, pairing single-use and revocation, RAG owner isolation, synthetic market disclosure, orchestrated analysis, paper proposal validation, duplicate prevention, LIVE rejection, stale-data rejection, cross-owner proposal isolation, and the published risk policy.
- Full regression suites, builds, migrations, and readiness were re-run (Section 8.4).
- Evidence: `docs/qa/phase14-e2e-acceptance-2026-11-19.json`.

Still open: release-candidate rollback/recovery drill, CI wiring for the acceptance harnesses, and complete OpenAPI response-schema annotations.

### 8.3 Phase 14 acceptance result

| Category | Checks | Result |
|---|---:|---|
| Backend readiness | 1 | 1/1 |
| Authentication and session security | 7 | 7/7 |
| Device pairing and revocation | 6 | 6/6 |
| Owner-scoped RAG | 3 | 3/3 |
| Synthetic market foundation | 3 | 3/3 |
| Proposal validation and risk policy | 6 | 6/6 |
| **Total** | **26** | **26/26** |

The summarized evidence includes:

- owner and intruder sessions authenticated with bearer tokens;
- revoked sessions and malformed tokens rejected with `401`;
- pairing code claimed once, replay rejected, device-bound session revoked with the device;
- RAG ingest labelled `local-hash-v1`, owner retrieval successful, cross-owner search/document/source access denied;
- market feed labelled `synthetic-fixture-v1`, `liveFeedConfigured: false`, 60 valid candles, quality score 100;
- orchestration status `DEGRADED` with 20 stages and 0 failed stages because external evidence was not supplied;
- PAPER proposal `VALIDATED` with risk score 11, risk level `LOW`, max loss INR 119.99, reward-to-risk ratio 2.0, and `ordersPlaced: 0`;
- duplicate proposal rejected by the duplicate-prevention window;
- LIVE proposal rejected on a separate instrument (`BANKNIFTY`) solely by the compliance gate, with `ordersPlaced: 0`;
- stale-data proposal rejected on a separate instrument (`FINNIFTY`) solely by the 15-minute freshness policy;
- cross-owner proposal listing and lookup denied;
- risk policy `TRADE-RISK-1.0`, max risk INR 5,000, minimum reward-to-risk 1.5, live execution disabled.

### 8.4 Verification actually run in the second pass

| Check | Result | Evidence |
|---|---|---|
| Backend production build | Passed | `npm run build` |
| Backend full Jest suite | **121 suites / 1,510 tests passed** | `npm test -- --runInBand` |
| Web unit tests | **19 files / 35 tests passed** | `ng test --watch=false` |
| Web production build | Passed; initial bundle **331.18 kB**; no budget warning | `npm run build` |
| Mobile Flutter tests | **11/11 passed** | `flutter test` |
| Desktop Flutter tests | **1/1 passed** | `flutter test` |
| Mobile analyzer | No issues | `flutter analyze` |
| Phase 14 end-to-end acceptance | **26/26 passed** | `docs/qa/phase14-e2e-acceptance-2026-11-19.json` |
| Prisma migration status | **10 migrations found; schema up to date** | `npx prisma migrate status --config prisma7.config.ts` |
| Foundation readiness | `ready`; PostgreSQL, MongoDB, Redis, Qdrant all `up` | `GET /api/v1/health` |

The backend test log contains expected error/warning lines from negative-path tests (for example, a simulated unreachable workflow target and simulated TTS failures). The suite result is 121/121 suites and 1,510/1,510 tests passed.

### 8.5 Real vs simulated vs blocked

| Class | Items |
|---|---|
| **Real local implementation and evidence** | DB-backed bearer sessions and revocation; scrypt credentials; pairing codes and device-bound sessions; owner-scoped RAG with Qdrant and PostgreSQL checks; synthetic market adapter and API; orchestrated analysis endpoint; persisted paper proposals and deterministic risk decisions; Angular market workspace; 26/26 end-to-end acceptance; full backend, web, mobile, and desktop tests; backend and web builds. |
| **Explicitly simulated** | Market prices, candles, and volumes are deterministic `synthetic-fixture-v1` fixtures. Macro, news, fundamental, intermarket, and sector evidence was not supplied, so orchestrated analysis reports `DEGRADED` rather than inventing it. Embeddings are deterministic lexical hashes labelled `local-hash-v1`, not semantic transformer embeddings. |
| **Blocked by external dependency or approval** | Phase 12 Groww live execution (compliance/feasibility not confirmed); Phase 9 live market feed (no configured provider); Phase 7 physical Android acceptance (no real phone); Phase 8 vision/gesture (not implemented and no hardware acceptance); UI design-freeze ratification; remote/non-local deployment hardening and foundation-loss survivability; release rollback/recovery drill; CI wiring and complete OpenAPI response schemas. |

### 8.6 Security and non-exposure notes

- No plaintext password, bearer token, pairing code, provider key, `.env` value, Groww credential, or OTP was written to the repository or acceptance evidence.
- Session tokens and pairing codes are stored only as hashes. Passwords are stored only as salted scrypt hashes.
- Cross-owner reads return `404`, reducing existence disclosure.
- The development identity header is behind an explicit flag. Production defaults to `false`; any non-local deployment must keep it `false`.
- The acceptance credentials are local development credentials only. They were generated in-process and supplied through environment variables; the plaintext values were not recorded.
- `LOCK_SCREEN` was never invoked. No Groww order was placed.
- The database was not reset. The Phase 2 migration is additive and is recorded as applied.

### 8.7 How to reproduce the Phase 14 evidence

```powershell
# Backend build and full tests
cd C:\ASTRA-MIGRATION-RECEIVED\ASTRA\backend
npm.cmd run build
npm.cmd test -- --runInBand

# Local provisioning (confirmation-gated; use local-only secrets)
$env:ASTRA_DEV_PROVISION_CONFIRM='PROVISION_LOCAL_DEVELOPMENT_AUTOMATION'
npm.cmd run provision:dev-automation -- phase1.owner "Phase 1 Owner" phase14-owner-desktop "Phase 14 Owner Desktop"
npm.cmd run provision:dev-automation -- phase1.intruder "Phase 1 Intruder" phase14-intruder-desktop "Phase 14 Intruder Desktop"

$env:ASTRA_DEV_PROVISION_CONFIRM='PROVISION_LOCAL_CREDENTIALS'
$env:ASTRA_CREDENTIAL_PASSWORD='<local secret>'
npm.cmd run provision:credentials -- phase1.owner
$env:ASTRA_CREDENTIAL_PASSWORD='<local secret>'
npm.cmd run provision:credentials -- phase1.intruder

# Phase 14 end-to-end acceptance against the running backend
$env:ASTRA_E2E_BASE_URL='http://127.0.0.1:3000/api/v1'
$env:ASTRA_E2E_OWNER_USERNAME='phase1.owner'
$env:ASTRA_E2E_OWNER_PASSWORD='<local secret>'
$env:ASTRA_E2E_OWNER_UEID='USR-962b31f8-c62e-4905-b86a-cf9b23fea55b'
$env:ASTRA_E2E_INTRUDER_USERNAME='phase1.intruder'
$env:ASTRA_E2E_INTRUDER_PASSWORD='<local secret>'
$env:ASTRA_E2E_INTRUDER_UEID='USR-6007f236-6348-40fe-9e61-b6cb6092e8e1'
$env:ASTRA_E2E_EVIDENCE_PATH='../docs/qa/phase14-e2e-acceptance-2026-11-19.json'
node scripts/phase14-e2e.mjs

# Web and clients
cd ..\frontend\web; npm.cmd test -- --watch=false; npm.cmd run build
cd ..\..\mobile\app; flutter analyze; flutter test
cd ..\..\desktop\app; flutter test
```

The harness refuses to run without `ASTRA_E2E_OWNER_PASSWORD`, and it never prints the values it receives.

## 9. Voice interaction fix (2026-11-19, follow-up)

The ASTRA page loaded and entered `LISTENING`, but neither assistant produced a
spoken reply. Both failures were at the response provider, not the microphone or
the browser.

### 9.1 Root causes and fixes

| Symptom | Root cause | Fix |
| --- | --- | --- |
| JARVIS turn stayed `ACCEPTED` with no reply | Groq returned HTTP 404 `model_not_found` for `llama-3.3-70b-versatile`; the configured key no longer has access to that model | Default and local `.env` now use `qwen/qwen3.8-27b`, which was verified with the configured key |
| FRIDAY turn timed out | The OpenAI-compatible `/v1/chat/completions` path on Ollama does not reliably honor `think:false` for Qwen3; hidden reasoning consumed the 90 s timeout, and a cold model load took about 48 s | FRIDAY now calls Ollama's native `/api/chat` with `think:false`, `keep_alive: '30m'`, timeout raised to 180 s; a warm reply takes about 5 s |
| Reply text could contain `/think` | Qwen3 occasionally appends the literal control token | The provider strips `/think` and `/no_think` from replies |
| Silent failures were easy to miss | The orb badge only showed `ONLINE`; the mic hint was tooltip-only; a blocked microphone produced no visible guidance | Added a persistent "CLICK THE CORE AND SPEAK" hint, a `MIC BLOCKED` badge, and an actionable browser-permission transcript message |
| Bearer sessions were ignored by the voice client | `JarvisService` always sent the development header | It now prefers `Authorization: Bearer <sessionToken>`, falling back to `x-astra-user-ueid`; four unit tests cover both paths |

No provider key, `.env` value, OTP, or Groww credential is recorded in this
report or in any committed file. The local `backend/.env` change is
intentionally uncommitted.

### 9.2 Verified evidence

API-level (`http://localhost:3000/api/v1`, identity `USR-DIVYA-ASTRA-001`):

- JARVIS: `COMPLETED`, provider `groq:qwen/qwen3.8-27b`, 898 ms, non-empty reply.
- FRIDAY: `COMPLETED`, provider `ollama:qwen3:8b`, 5,477 ms, non-empty reply.
- TTS: HTTP 200, `audio/mpeg`, 21,732 bytes.
- STT: HTTP 200, `groq:whisper-large-v3-turbo`, transcript matched the spoken probe.

Live page (`http://localhost:4200/astra`, in-app browser):

- JARVIS turn produced a full reply transcript and entered `SPEAKING`.
- FRIDAY turn produced a full reply transcript and entered `SPEAKING`.
- No console errors during either turn.
- With browser microphone permission blocked, clicking the core showed
  `MIC BLOCKED` and the permission instructions instead of failing silently.

Regression runs after the fix:

- Backend: 121 suites / 1,512 tests passed.
- Web: 20 files / 39 tests passed.
- Web production build succeeded.

### 9.3 Remaining limitation

The automated browser does not grant microphone permission, so a real
microphone-to-speaker acceptance run on production hardware is still a Phase 5
item. The three stages were each verified independently (browser turn path and
TTS on the live page, STT through the API with a real audio probe), but they
were not exercised as one continuous physical voice session.

## 10. Hands-free listening (2026-11-20, follow-up)

Speaking previously required clicking the ASTRA core before every single turn:
recognition was stopped when a final transcript arrived and was not re-armed
after the reply.

### 10.1 What changed

- Listening now starts automatically when the page loads (after the one-time
  browser microphone permission) and re-arms automatically after every reply,
  including Fish Audio, browser TTS, and watchdog-released turns.
- The former click-to-record fallback is no longer entered for transient
  speech-recognition errors (`no-speech`, `aborted`, `network`). The mic stays
  armed and retries, instead of switching to a 15-second clip that needed a
  second click.
- The mode badge is now a mute control. Clicking `LISTENING` mutes continuous
  listening (`MIC OFF`) and clicking `MIC OFF` re-arms it. The preference is
  remembered in `localStorage`.
- The "CLICK THE CORE AND SPEAK" hint was removed. The hint now appears only
  when action is needed: one-time mic permission, or voice is muted.
- The per-frame background transform no longer runs through an Angular binding,
  removing a dev-mode `ExpressionChangedAfterItHasBeenCheckedError` and a
  change-detection pass on every animation frame.
- Clicking the core remains available to interrupt a reply; it is no longer
  required to start one.

### 10.2 Verified evidence

- Web tests: 20 files / 45 tests passed (six new hands-free tests).
- Web production build succeeded.
- Live page (`http://localhost:4200/astra`): listening started automatically on
  load with no click. In the automated browser, which denies microphone access,
  the page reported `MIC BLOCKED` with one-time permission instructions.
- Mute round-trip on the live page: `MIC BLOCKED` → click → `MIC OFF` → click →
  listening re-armed (`MIC BLOCKED` again only because the automated browser
  denies the microphone).
- Simulated reply cycle on the live page: `SPEAKING` → automatic re-arm attempt,
  with zero console errors.
- The market page's 5-second test timeout was raised to 20 seconds; its three
  tests passed in the full parallel suite after previously timing out only
  under load.

### 10.3 Remaining limitation

The automated browser cannot grant microphone permission, so the continuous
`LISTENING → reply → LISTENING` cycle with a real microphone is still a Phase 5
acceptance item. In a normal browser, allow the microphone once; no further core
taps are needed.
