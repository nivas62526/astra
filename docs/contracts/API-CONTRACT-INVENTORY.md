# ASTRA API Contract Inventory

**Status:** Phase 1 implementation baseline — reconciled against runtime OpenAPI and the two-user security acceptance harness on 2026-11-19.
**Runtime artifact:** `docs/contracts/openapi.runtime-2026-11-19.json` (fetched from `GET /api/docs-json` on backend port 3100).
**Annotated contract:** `docs/contracts/openapi.yaml`.
**API prefix/version defaults:** `/api/v1` (`API_PREFIX=api`, `API_VERSION=1`; runtime overrides may change these).
**Global HTTP behavior:** Helmet; configured CORS; JSON body limit; request-context middleware; global exception filter; HTTP logging; `ApiResponseInterceptor`; global `ValidationPipe` with `whitelist=true`, `forbidNonWhitelisted=true`, `transform=true`.

## Identity and authorization

- Identity is supplied through `x-astra-user-ueid`.
- The global `IdentityGuard` denies every non-public HTTP route when the header is missing, empty, or refers to an unknown/inactive user. It returns `401 UNAUTHORIZED`.
- Services and other non-HTTP execution contexts are not treated as HTTP requests; WebSocket gateways enforce their own registration and device-ownership protocol.
- `@Public()` explicitly allowlists health probes, the root hello route, and the read-only operational metrics route. No data-bearing route is public.
- The global `AuthorizationGuard` enforces route-level `@RequirePermission` metadata.
- Permissions implemented in Phase 1:
  - `conversation:READ`, `conversation:WRITE` for conversations and messages.
  - `knowledge:READ`, `knowledge:WRITE` for knowledge sources and documents.
  - `jarvis:WRITE` for turns, previews, device registration, TTS, and transcription.
  - `automation:AUTOMATE` for task creation, listing, lifecycle, and execution reporting.
- Ownership is enforced in the service layer, not only at the route layer:
  - `Conversation.ownerUeid` and `KnowledgeSource.ownerUeid` are persisted from the authenticated actor.
  - Conversation/message reads and writes require parent-conversation ownership.
  - Knowledge document reads and writes require parent-source ownership.
  - Cross-user reads/writes return `404` for conversation/knowledge resources to avoid existence disclosure.
  - Automation reads, approval, rejection, and cancellation require `actorUeid` ownership; cross-user automation access returns `403`.
- The identity header is an identity selector, **not by itself proof of an authenticated remote session**. Phase 1 is a local single-owner deployment. A remote deployment still requires an authenticated session/token layer and transport security.

## Route inventory (runtime-confirmed)

All paths are relative to `/api/v1`.

| Controller area | Method | Relative path | Identity policy | Permission | Request contract |
|---|---|---:|---|---|---|
| Observability | GET | `/system/metrics` | Explicit public | — | none |
| Health | GET | `/health` | Explicit public | — | none |
| Health | GET | `/health/live` | Explicit public | — | none |
| Health | GET | `/health/ready` | Explicit public | — | none |
| Conversations | POST | `/conversations` | Required | `conversation:WRITE` | `CreateConversationDto` |
| Conversations | GET | `/conversations` | Required | `conversation:READ` | owner-scoped |
| Conversations | GET | `/conversations/:ueid` | Required | `conversation:READ` | path `ueid`; owner-scoped |
| Messages | POST | `/conversations/:ueid/messages` | Required | `conversation:WRITE` | `CreateMessageDto`; parent ownership |
| Messages | GET | `/conversations/:ueid/messages` | Required | `conversation:READ` | path `ueid`; parent ownership |
| Knowledge | GET | `/knowledge/status` | Required | `knowledge:READ` | none |
| Knowledge | POST | `/knowledge/sources` | Required | `knowledge:WRITE` | `CreateKnowledgeSourceDto` |
| Knowledge | GET | `/knowledge/sources` | Required | `knowledge:READ` | owner-scoped |
| Knowledge | POST | `/knowledge/sources/:ueid/documents` | Required | `knowledge:WRITE` | `CreateKnowledgeDocumentDto`; source ownership |
| Knowledge | GET | `/knowledge/sources/:ueid/documents` | Required | `knowledge:READ` | path `ueid`; source ownership |
| JARVIS | POST | `/jarvis/turns` | Required | `jarvis:WRITE` | `SubmitJarvisTurnDto`; actor-bound conversation |
| JARVIS | POST | `/jarvis/actions/preview` | Required | `jarvis:WRITE` | `PreviewJarvisActionDto` |
| JARVIS devices | POST | `/jarvis/devices/register` | Required | `jarvis:WRITE` | `RegisterJarvisDeviceDto` |
| JARVIS | POST | `/jarvis/tts` | Required | `jarvis:WRITE` | `SynthesizeSpeechDto` |
| JARVIS | POST | `/jarvis/transcriptions` | Required | `jarvis:WRITE` | multipart `audio`, optional `language` |
| Automation | POST | `/automation/tasks` | Required | `automation:AUTOMATE` | `CreateAutomationTaskDto` |
| Automation | GET | `/automation/tasks` | Required | `automation:AUTOMATE` | optional `status`; owner-scoped |
| Automation | GET | `/automation/tasks/:ueid` | Required | `automation:AUTOMATE` | path `ueid`; owner-only |
| Automation | PATCH | `/automation/tasks/:ueid/approve` | Required | `automation:AUTOMATE` | path `ueid`; owner-only |
| Automation | PATCH | `/automation/tasks/:ueid/reject` | Required | `automation:AUTOMATE` | `RejectAutomationTaskDto`; owner-only |
| Automation | DELETE | `/automation/tasks/:ueid/cancel` | Required | `automation:AUTOMATE` | path `ueid`; owner-only |
| Root | GET | `/` (outside `/api/v1`) | Explicit public | — | none |

> Runtime route discovery found 20 versioned paths. The baseline closure pack's `/metrics` path was stale; the implemented route is `/system/metrics`.

## DTO validation contracts confirmed in source

### `CreateAutomationTaskDto`
- `actionType`: `@IsIn` allowlist (`OPEN_APPLICATION`, `CREATE_REMINDER`, `LOCK_SCREEN`, `TAKE_SCREENSHOT`).
- `summary`: string, length 1–500.
- `parameters`: optional object.
- `targetDeviceUeid`: optional string, max 100.
- `scheduledAt`: optional ISO 8601 date-time string.
- `recurring`: optional boolean.
- `cronExpr`: optional string, max 100, five-field cron regex.

### `RejectAutomationTaskDto`
- `reason`: optional string, max 500.

### `SubmitJarvisTurnDto`
- `agent`: optional, constrained to `ASTRA_AGENTS`.
- `conversationUeid`: optional string, length 1–250.
- `conversationTitle`: optional string, length 1–250.
- `message`: string, length 1–10,000.
- `client`: constrained to `JARVIS_CLIENTS`.

### `PreviewJarvisActionDto`
- `type`: constrained to `JARVIS_ACTION_TYPES`.
- `summary`: string, length 1–500.
- `parameters`: optional object.

### `RegisterJarvisDeviceDto`
- `client`: constrained to `JARVIS_CLIENTS`.
- `deviceId`: string, length 10–200.
- `displayName`: optional string, length 1–150.

### `CreateKnowledgeSourceDto`
- `name`: string, length 1–250.
- `type`: enum `FILE|WEB|RESEARCH|MARKET|USER|SYSTEM`.
- `uri`: optional URL, max 2,000.
- `description`: optional string, max 10,000.
- `metadata`: optional object.

### `CreateKnowledgeDocumentDto`
- `title`: string, length 1–500.
- `fileName`: optional string, max 500.
- `mimeType`: optional string, max 150.
- `fileSize`: optional integer, min 0, max `Number.MAX_SAFE_INTEGER`.
- `checksum`: optional string, max 128.
- `language`: optional string, max 20.
- `description`: optional string, max 10,000.
- `metadata`: optional object.

### `CreateConversationDto`
- `title`: optional string, length 1–250.

### `CreateMessageDto`
- `role`: one of `user|assistant|system`.
- `content`: string, length 1–10,000.

## Response envelope and error handling

Success responses are wrapped by `ApiResponseInterceptor`:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "REQ-...",
    "traceId": "TRC-...",
    "timestamp": "2026-11-19T00:00:00.000Z"
  }
}
```

Error responses use the global exception filter and include `success: false`, `statusCode`, `message`, `errorCode`, `requestId`, `traceId`, `path`, `method`, and `timestamp`. The TTS route writes an audio stream directly and is not JSON-wrapped on success.

## Evidence

- `docs/qa/phase1-security-acceptance-2026-11-19.json` — 21/21 live checks passed:
  - public health and metrics;
  - missing/unknown identity denied;
  - owner conversation/message creation and read;
  - cross-user conversation/message denial;
  - owner knowledge source/document creation;
  - cross-user knowledge denial;
  - owner automation task creation;
  - cross-user automation read/approve/reject denial;
  - owner scheduled approval and rejection.
- Backend Jest: 116 suites / 1,487 tests passed on 2026-11-19.
- Backend build: `npm run build` passed on 2026-11-19.

## Remaining release work

1. Add an authenticated session/token layer before any non-local deployment; the identity header alone is not authentication.
2. Add response DTO/`@ApiProperty` annotations or a Swagger CLI plugin so generated OpenAPI includes response schemas; current runtime OpenAPI documents paths and request bodies only.
3. Add rate-limit and audit assertions for identity-resolution failures and cross-user attempts.
4. Broaden two-user tests to automation execution reports and desktop WebSocket registration.
5. Promote the security harness into CI once a disposable test database is available.
