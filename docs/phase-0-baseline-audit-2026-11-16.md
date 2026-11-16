# ASTRA Phase 0 Baseline Audit

Date: 16 November 2026

## Scope

This report records the current repository and runtime baseline before further
implementation work. It is evidence only; it does not claim live acceptance
for services or devices that were not reachable during this audit.

## Repository state

- At audit start, branch `dev` was five commits ahead of `origin/dev`.
- HEAD: `927c405 feat(voice): route named assistants independently`.
- No staged or tracked working-tree modifications were present.
- Known untracked files remain:
  - `backend/tmp-list-users.js`, `backend/tmp-tts.js`, and `backend/tmp-turn.js`
    are local diagnostic scripts. They directly read local configuration and
    call the database or backend, so they must not be committed or treated as
    production tooling.
  - `docs/jarvis/_qa/` contains PDF and PNG render artifacts for the existing
    dual-agent Word report. They are internal QA artifacts, not deliverables.
- No repository `AGENTS.md` instructions were found.

## Repository inventory

The repository contains these active product surfaces:

- NestJS backend with identity, audit, events, automation, desktop channel,
  JARVIS, knowledge, market-intelligence, storage, health, queues and
  observability modules.
- Angular web workspace with ASTRA core voice experience, assistant,
  automation, market, portfolio, research, news, calendar and settings routes.
- Flutter Windows desktop client with speech-to-text, Fish Audio/platform TTS,
  JARVIS requests and a WebSocket automation dispatch client.
- Flutter Android/mobile client with speech-to-text, platform TTS and a
  JARVIS API client.
- Existing Prisma migrations through the automation-task foundation.

## Configuration baseline

`backend/.env` is present. Its variable names show a legacy single-provider
configuration (`AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` and
`AI_REQUEST_TIMEOUT_MS`) plus Fish Audio and infrastructure settings.

The new explicit `JARVIS_GROQ_*`, `FRIDAY_OLLAMA_*`, and
`SPEECH_TO_TEXT_GROQ_*` variable names are not present in the local file.
The committed runtime config provides a legacy migration fallback, but live
dual-agent acceptance requires explicit verified JARVIS and FRIDAY settings.
No secret values were inspected or recorded.

## Runtime baseline

At audit time, no `node`, `ollama`, PostgreSQL, Redis, MongoDB, or Qdrant
processes/listeners were found for the expected local service ports.

- `ollama` is installed, but `ollama list` and the local tags endpoint could
  not connect to `127.0.0.1:11434`.
- The backend health endpoint at `http://localhost:3000/api/v1/health` was not
  reachable.
- `npx prisma migrate status --schema prisma/schema.prisma` loaded the Prisma
  config and schema but ended with a schema-engine error because the database
  runtime was not available.
- Flutter is installed at the configured local SDK path. Two non-interactive
  desktop `flutter test` attempts produced no completion result in the audit
  shell, so desktop/mobile Flutter test status is **inconclusive**, not passed.

No processes were stopped, no containers were started, and no environment
values were changed during this baseline audit.

## Code and safety observations

### Identity and task foundation

The Prisma schema includes active user, role, permission, JARVIS device,
automation task and execution models. The backend registration path validates
an active user before creating or refreshing a device. Automation tasks have
approval, execution, result and target-device fields.

### Named assistants

The latest committed backend routes JARVIS to Groq and FRIDAY to local Ollama
without automatic fallback. It tags new conversations/messages by agent and
rejects cross-agent reuse. The Angular ASTRA voice surface recognizes the
assistant name and keeps separate conversation identifiers.

The Windows desktop and Android clients still send the earlier single-JARVIS
turn contract; they do not yet offer named-agent selection or independent
JARVIS/FRIDAY conversation state. This is an implementation item for the live
dual-agent and mobile phases, not evidence of failure in the web runtime.

### Desktop automation

The backend has a WebSocket registration, dispatch and execution-report flow.
The Windows client declares handlers for `OPEN_APPLICATION`,
`CREATE_REMINDER`, `TAKE_SCREENSHOT` and `LOCK_SCREEN`. The backend action
type list also contains `CUSTOM`; it must be removed or constrained to a typed
allowlist before making any claim of broad, safe laptop control.

### Documentation and product gaps

The repository contains targeted implementation reports and market-intelligence
checkpoints, but does not contain the full frozen source document families
referenced by the master roadmap. API-contract and design-freeze evidence is
therefore incomplete. The backend README is still the standard NestJS starter
README rather than an operational ASTRA guide.

## Verification evidence

| Command | Result |
| --- | --- |
| `npm test -- --watch=false` in `frontend/web` | Passed: 17 files, 29 tests. |
| Focused backend identity, automation, desktop gateway/channel, development provisioner and health tests | Passed: 9 suites, 94 tests. The expected simulated network error in a workflow-executor test was logged; the suite passed. |
| Focused backend named-assistant/configuration/conversation/message tests | Previously passed at current committed implementation: 8 suites, 43 tests. |
| `npm run build` in backend | Previously passed at current committed implementation. |
| `npm run build` in frontend/web | Previously passed at current committed implementation with a non-blocking initial bundle-budget warning (551.83 kB against 500 kB). |
| Full backend test invocation | Inconclusive in this audit shell: it emitted a simulated workflow error but did not yield a final test summary before the shell limit. |

## Phase gates

### Phase 0 result

Repository, code, tests, configuration names, migrations and runtime status
have been audited. The baseline is complete except for Flutter test execution,
which must be repeated in an interactive local terminal because the audit shell
did not return a result.

### Blockers before live acceptance

1. Start and verify the backend plus PostgreSQL, Redis, MongoDB and Qdrant.
2. Start Ollama and verify the exact configured FRIDAY model is installed.
3. Confirm the Groq project/key and exact JARVIS model are active without
   exposing credentials.
4. Run the real microphone-to-speaker test for both assistants on the target
   laptop.
5. Provide the full approved/frozen architecture, API-contract and UI-design
   documents, or explicitly authorize creation of reconciled replacement
   documents, before Phase 1 changes are made.

### Recommended next implementation order

1. Resolve the runtime baseline and conduct Phase 3 live dual-agent acceptance.
2. Reconcile requirements, API contracts, ADRs and design freeze under Phase 1.
3. Re-audit and constrain the desktop `CUSTOM` automation path before expanding
   laptop-control workflows.
4. Update desktop and mobile clients to the named-assistant API contract only
   after the backend contract is live-verified.
