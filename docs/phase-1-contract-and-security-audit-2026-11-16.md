# ASTRA Phase 1 — Contract and Security Audit

**Date:** 2026-11-16 (live acceptance completed 2026-11-18; closure update 2026-11-19)  
**Status:** Contract/security changes implemented and live-verified locally. **Closure update 2026-11-19:** all audit gaps below except `LOCK_SCREEN` approval and UI design ratification are closed; see `docs/qa/PHASE-1-ACCEPTANCE-STATUS.md` and `docs/qa/REQUIREMENTS-TRACEABILITY.md`.  
**Scope:** Code-grounded API/client contract integrity, least-privilege protection, removal of unimplemented automation surfaces, and live acceptance of the local runtime, desktop channel, providers, and voice chain.

## What changed

### Automation response contract

The application-wide `ApiResponseInterceptor` is the sole owner of the REST success envelope:

```json
{
  "success": true,
  "data": {},
  "meta": { "requestId": "…", "traceId": "…", "timestamp": "…" }
}
```

`AutomationController` had returned its own `{ success, data }` object, which the global interceptor wrapped again. Clients consequently received `data.success` / `data.data` instead of the shape consumed by Angular. Creation, listing, lookup, approval, rejection, and cancellation now return raw handler data, so the interceptor emits one envelope only. The Angular automation client now reads the shared runtime API base URL and sends the configured `x-astra-user-ueid` identity header on every protected automation request.

### Implemented desktop-action allowlist

The public API, WebSocket registration filter, Angular type, and automation UI now agree on four actions:

| Action | Desktop handler | Current safety behavior |
| --- | --- | --- |
| `OPEN_APPLICATION` | Yes | Windows-only four-item executable allowlist |
| `CREATE_REMINDER` | Yes | Writes and verifies a local reminder file |
| `TAKE_SCREENSHOT` | Yes | Windows-only; verifies non-empty output before success report |
| `LOCK_SCREEN` | Yes | Windows-only; pending approval and never automatic testing |

`CUSTOM` and `SEND_MESSAGE` are no longer requestable automation task types. Neither had a safe, end-to-end desktop implementation. A new action requires a reviewed desktop handler, parameter validation, confirmation policy, and focused regression coverage before it is exposed.

The non-executing JARVIS action-preview contract was aligned to the same four named actions. It still only previews an action; it does not execute one.

### JARVIS endpoint authorization

`POST /api/v1/jarvis/tts` and `POST /api/v1/jarvis/actions/preview` now require `jarvis:WRITE`, matching turn submission, transcription, and device registration. Requests must include a valid active ASTRA identity in `x-astra-user-ueid` with that permission.

### Voice surface cleanup

The visible debug panel and its text-only “bypass STT” input were removed from the production ASTRA screen. Camera and gesture controls are not visible as buttons; they remain explicit voice-initiated opt-ins. Gesture analysis is visual-only and pauses while a speech turn or reply is active. Browser console diagnostics are disabled by default and emit only when `localStorage.astra.debug` is explicitly set to `"true"`.

## Contract snapshot

| Surface | Endpoint / protocol | Authorization | Result |
| --- | --- | --- | --- |
| Assistant turn | `POST /api/v1/jarvis/turns` | `jarvis:WRITE` | global envelope; `data` is `JARVIS-TURN-1.0` |
| Speech transcription | `POST /api/v1/jarvis/transcriptions` | `jarvis:WRITE` | global envelope |
| Speech synthesis | `POST /api/v1/jarvis/tts` | `jarvis:WRITE` | MP3 stream; controller owns response |
| Action preview | `POST /api/v1/jarvis/actions/preview` | `jarvis:WRITE` | global envelope; `executionAvailable: false` |
| Automation tasks | `/api/v1/automation/tasks…` | `automation:AUTOMATE` | one global envelope, never nested |
| Desktop channel | WebSocket `REGISTER`, `DISPATCH`, `EXECUTION_REPORT` | active owned device plus `automation:AUTOMATE` | WebSocket envelopes |

The backend remains authoritative for identity checks, permissions, device ownership, state transitions, dispatch correlation, and persisted execution reports. A client-side success display is never treated as execution success.

## Verification performed

### Automated regression and builds

From `C:\ASTRA-MIGRATION-RECEIVED\ASTRA`:

```powershell
Set-Location backend
npm test -- --runInBand
npm run build

Set-Location ..\frontend\web
npx ng test --watch=false --include='src/app/core/services/automation.service.spec.ts' --include='src/app/pages/automation/automation.spec.ts' --include='src/app/features/astra-core/astra.component.spec.ts'
npm run build

Set-Location ..\..\desktop\app
flutter test

Set-Location ..\..\mobile\app
flutter test
```

| Check | Result |
| --- | --- |
| Backend full Jest suite | **114 suites, 1,469 tests passed** |
| Backend focused Phase 1 contract suites | **6 suites, 68 tests passed** |
| New AI config regression suite | **1 suite, 4 tests passed** |
| Backend production build | **passed** |
| Web focused tests | **3 suites, 15 tests passed** |
| Web production build | **passed**, with the existing 551.75 kB initial bundle against a 500 kB budget warning |
| Desktop Flutter tests | **1 test passed** |
| Mobile Flutter tests | **7 tests passed** |

The executor exception test intentionally logs a simulated `Network unreachable` error while confirming it becomes a controlled `EXECUTION_EXCEPTION`; it is an expected test path, not a live failure. The web bundle-size warning predates this phase and is not a build failure.

## Live acceptance completed - 2026-11-18

> Historical note: the 2026-11-16 audit correctly recorded that live acceptance could not run because the Docker daemon and local providers were unavailable. That blocker was resolved on 2026-11-18. The evidence below supersedes the earlier limitation.

Acceptance used a clean backend instance on `http://127.0.0.1:3100/api/v1` against the working host PostgreSQL on `5432` and the Docker Redis, MongoDB, and Qdrant containers. The pre-existing backend on port `3000` was left running and untouched. Health reported `ready` with PostgreSQL, MongoDB, Redis, and Qdrant all `up`.

### Provisioning and desktop registration

| Item | Value |
| --- | --- |
| Actor | `USR-DIVYA-ASTRA-001` |
| Device | `JDEV-680ba494-7e95-45c2-ab06-90efe8c76318` |
| Device key | `astra-phase1-windows-001` |
| Display name | `ASTRA Phase 1 Acceptance Laptop` |
| Client | Real Flutter Windows release build with `ASTRA_USER_UEID`, `ASTRA_DEVICE_UEID`, and `ASTRA_API_BASE_URL` build defines |

The desktop registered over `ws://127.0.0.1:3100/ws/automation` with all four supported actions: `LOCK_SCREEN`, `TAKE_SCREENSHOT`, `CREATE_REMINDER`, and `OPEN_APPLICATION`. After the backend was restarted, the same client reconnected and re-registered without a rebuild.

### Persisted desktop execution

Every row below came from the real Windows desktop agent and was read back from persisted task and execution records as `COMPLETED`.

| Action | Task | Execution | Observed result |
| --- | --- | --- | --- |
| `OPEN_APPLICATION` | `ATASK-13e9e0be-2067-4157-b9bc-95ebaa412d34` | `AEXEC-ef6309a3-014e-49b4-96f0-4a52852dcf4c` | Notepad launched; process id `36692` reported |
| `CREATE_REMINDER` | `ATASK-73b65960-5db3-4395-b753-92596d42021f` | `AEXEC-f1128f04-3c4d-4f2e-a140-05b8b660aa96` | `astra_reminder_1794992135668.txt`, 59 bytes, exact content verified |
| `TAKE_SCREENSHOT` | `ATASK-d058d661-6d8c-486e-85a6-38933a10d385` | `AEXEC-21a95c2f-a2eb-4540-ba03-86a907869510` | `astra_screenshot_1794992137215.png`, 262,527 bytes, decodes 1536x960 |

An earlier acceptance pass also completed `OPEN_APPLICATION` (`ATASK-bcf414f9-b98f-46ab-bbf7-ef93ff872b98`), `CREATE_REMINDER` (`ATASK-2792bf24-e400-43d5-9685-003fdb3cad2e`), and `TAKE_SCREENSHOT` (`ATASK-be42e3b6-4652-4522-82d3-9e06bbed33a8`), including a 944,354-byte 1536x960 screenshot. A reminder created after the backend restart (`ATASK-f01ea463-1ea4-4d78-9512-16c7b1485e83`) also completed and wrote a verified 60-byte file, confirming reconnection.

`LOCK_SCREEN` was not invoked. It remains excluded pending separate manual approval.

### Providers and full voice chain

| Stage | Provider / model | Evidence |
| --- | --- | --- |
| JARVIS turn | Groq `qwen/qwen3.8-27b` | Correct reply in 652 ms; conversation `CON-4691b9a4-d1e5-486b-b214-6ba5621d4e87` |
| FRIDAY turn | Ollama `qwen3:8b` | Correct reply in 53.9 s; conversation `CON-c0938126-c8f9-4fa3-b157-326411a20906` |
| STT | Groq Whisper | Exact transcript returned for each synthesized WAV prompt |
| JARVIS TTS | Fish Audio | `astra_tts_jarvis.mp3`, 30,928 bytes, 1.93 s; MP3 header `FF-FB-90-C4`; MediaPlayer decoded and played |
| FRIDAY TTS | Fish Audio | `astra_tts_friday.mp3`, 114,519 bytes, 7.16 s; MediaPlayer decoded and played |
| Cross-agent isolation | Backend conversation ownership | Reusing a JARVIS conversation for FRIDAY returned HTTP `409` |

The voice chain was exercised with synthesized WAV prompts rather than a live browser microphone capture. Speech recognition, named-assistant turns, and speech synthesis all ran through the real configured providers.

A separate fault-injection instance on port `3101` used unreachable provider endpoints. Both named assistants returned `ACCEPTED` with assistant state `UNAVAILABLE`, honest limitation text, and no cross-agent fallback. This was a controlled network-failure test, not a real provider outage.

### Security and negative checks

| Check | Result |
| --- | --- |
| No identity on turns, automation create/list, transcription, TTS, or preview | `401` on all six endpoints |
| `CUSTOM` and `SEND_MESSAGE` task creation | `400` for both |
| Invalid JARVIS preview type | `400` |
| Valid JARVIS preview | `executionAvailable: false`, `CONFIRMATION_REQUIRED`, four allowlisted action types only |
| Reject a pending task | `REJECTED` |
| Cancel a pending task | `CANCELLED` |
| Target an unavailable device | `FAILED` with `DESKTOP_NOT_AVAILABLE` |
| Approve an already-completed task | `409` |
| WebSocket unknown device | `DEVICE_NOT_FOUND` |
| WebSocket unknown actor | `UNAUTHORIZED` |
| WebSocket execution report before registration | `REPORT_REJECTED` |

### Named-assistant configuration regression

The first live JARVIS turn exposed a module-load ordering bug in `backend/src/config/ai.config.ts`: the legacy `AI_PROVIDER`, `AI_MODEL`, and `AI_API_KEY` fallbacks were read before the `registerAs` factory loaded `.env`, so the named JARVIS provider resolved empty. The reads now occur inside the factory. `backend/src/config/ai.config.spec.ts` adds four regression tests covering the legacy fallback. No credential values are recorded in this report or committed to source control.

### Repeatable acceptance harness

`tools/phase1-live-acceptance.mjs` codifies the non-destructive acceptance path:

```powershell
node tools/phase1-live-acceptance.mjs --actor USR-DIVYA-ASTRA-001 --device JDEV-680ba494-7e95-45c2-ab06-90efe8c76318 --output docs\qa\phase1-live-acceptance-2026-11-18.json
```

The default run executed ten checks: health, six unauthenticated endpoints, unsupported actions, preview contract, reminder execution, duplicate approval, rejection, cancellation, unavailable device, and three WebSocket negatives. It passed **10/10**. With `--desktop-actions`, the harness additionally launched Notepad and captured a 1536x960 PNG; that run passed **12/12 in 4.0 seconds**. Evidence is archived at `docs/qa/phase1-live-acceptance-2026-11-18.json`. The harness never invokes `LOCK_SCREEN`; the extra desktop actions are opt-in.

### Simulated versus real evidence

| Evidence class | Items |
| --- | --- |
| Real | Service health; development provisioning; desktop WebSocket registration and reconnect; three persisted desktop actions; Groq and Ollama turns; Groq Whisper transcription; Fish Audio synthesis and MP3 playback; HTTP/WebSocket security negatives; full Jest, Flutter, and web suites; backend and web builds |
| Simulated or fault-injected | Provider/network paths in unit tests; web and Flutter widget tests; the unreachable-provider failure probe; synthesized WAV voice prompts instead of a live microphone; `LOCK_SCREEN` not executed |

## Master-plan Phase 1 gaps at audit time — closure update

This report closed the contract/security audit and its live acceptance at the time of writing. The broader master-plan Phase 1 deliverables were recorded as open on 2026-11-18. Their status as of 2026-11-19 is:

1. **API contract completion (roadmap item 09) — CLOSED.** Runtime OpenAPI was fetched to `docs/contracts/openapi.runtime-2026-11-19.json`; `docs/contracts/openapi.yaml` and `docs/contracts/API-CONTRACT-INVENTORY.md` document every implemented path, permission, ownership rule, and request DTO.
2. **Architecture decision records — CLOSED.** ADR-001 through ADR-004 were added; ADR-002 is Accepted for the local single-owner deployment with the remote session layer deferred to Phase 2.
3. **Two-user permission and ownership proof — CLOSED.** `tools/phase1-security-acceptance.mjs` passed 21/21 live checks across conversations, messages, knowledge, and automation ownership; evidence is in `docs/qa/phase1-security-acceptance-2026-11-19.json`.
4. **Screen inventory and high-fidelity UI design freeze — DRAFT, NON-BLOCKING.** `docs/ui/SCREEN-INVENTORY-AND-DESIGN-FREEZE.md` is present; product-owner ratification and approved visual references are still required.
5. **Requirements-to-test traceability — CLOSED.** `docs/qa/REQUIREMENTS-TRACEABILITY.md` maps Phase 1 requirements to tests and live evidence.
6. **`LOCK_SCREEN` acceptance — APPROVAL-GATED.** Deliberately untested; requires separate written manual approval before any execution.

## Files changed in this phase

### Contract and security changes (2026-11-16)

- `backend/src/automation/automation.types.ts`
- `backend/src/automation/automation.controller.ts`
- `backend/src/automation/automation.controller.spec.ts`
- `backend/src/automation/automation.service.spec.ts`
- `backend/src/jarvis/actions/jarvis-action.types.ts`
- `backend/src/jarvis/actions/jarvis-action.controller.ts`
- `backend/src/jarvis/jarvis-tts.controller.ts`
- `backend/src/jarvis/jarvis-access-control.controller.spec.ts`
- `frontend/web/src/app/core/services/automation.service.ts`
- `frontend/web/src/app/core/services/automation.service.spec.ts`
- `frontend/web/src/app/pages/automation/automation.ts`
- `frontend/web/src/app/pages/automation/automation.spec.ts`
- `frontend/web/src/app/features/astra-core/astra.component.html`
- `frontend/web/src/app/features/astra-core/astra.component.ts`

### Live acceptance additions (2026-11-18)

- `backend/src/config/ai.config.ts` (legacy fallback moved inside the `registerAs` factory)
- `backend/src/config/ai.config.spec.ts`
- `tools/phase1-live-acceptance.mjs`
- `docs/qa/phase1-live-acceptance-2026-11-18.json`
