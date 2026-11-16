# ASTRA Phase 1 — Contract and Security Audit

**Date:** 2026-11-16  
**Status:** Implemented where verified locally; live acceptance remains blocked by unavailable local runtime dependencies.  
**Scope:** Code-grounded API/client contract integrity, least-privilege protection, and removal of unimplemented automation surfaces.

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

From `C:\ASTRA-MIGRATION-RECEIVED\ASTRA`:

```powershell
Set-Location backend
npm test -- --runInBand src/automation/automation.controller.spec.ts src/automation/automation.service.spec.ts src/jarvis/jarvis-access-control.controller.spec.ts src/jarvis/actions/jarvis-action.service.spec.ts src/jarvis/jarvis-transcription.controller.spec.ts src/automation/desktop/desktop-channel.service.spec.ts
npm run build

Set-Location ..\frontend\web
npx ng test --watch=false --include='src/app/core/services/automation.service.spec.ts' --include='src/app/pages/automation/automation.spec.ts' --include='src/app/features/astra-core/astra.component.spec.ts'
npm run build
```

- Backend focused tests: **6 suites, 68 tests passed**.
- Web focused tests: **3 suites, 15 tests passed**.
- Backend production build: **passed**.
- Web production build: **passed** with the existing initial-bundle budget warning: 551.75 kB against a 500 kB budget.

The executor exception test intentionally logs a simulated `Network unreachable` error while confirming it becomes a controlled `EXECUTION_EXCEPTION`; it is an expected test path, not a live failure.

## Live acceptance still required

No local backend, PostgreSQL, Redis, MongoDB, Qdrant, Ollama, or registered desktop client was started by this audit. Docker CLI and the compose manifest are present, but the Docker Desktop Linux daemon is unavailable on this machine. This report therefore does **not** claim live completion of provider availability, browser microphone capture, Fish Audio playback, identity/device provisioning, desktop registration, or any persisted end-to-end desktop execution.

The original runtime evidence is in `docs/phase-0-baseline-audit-2026-11-16.md`.

Before live verification, start Docker Desktop and wait until its engine reports as running. Then start the sanctioned local development stack and use the documented development provisioning route to create an active actor and an owned active device. Do not create raw database records or put provider credentials in source control. Then:

1. Register the desktop over WebSocket and capture a successful acknowledgement.
2. Run `OPEN_APPLICATION` and confirm dispatch, `EXECUTION_REPORT`, and persisted terminal status.
3. Run `CREATE_REMINDER` and inspect its reported file and exact content.
4. Run `TAKE_SCREENSHOT` and inspect image existence, non-zero size, and readability.
5. Verify microphone → transcription → named assistant → Fish Audio playback for each provider separately.

Do not test `LOCK_SCREEN` without separate manual approval.

The broad backend Jest command and the focused Flutter command were also initiated, but the available terminal capture did not return a terminal result summary before its bounded window closed. They are deliberately not recorded as passes; the focused backend and web results above are the verified regression evidence for this phase.

## Files changed in this phase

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
