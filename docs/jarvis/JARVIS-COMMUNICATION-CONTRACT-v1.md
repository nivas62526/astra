# JARVIS Communication Contract v1

`POST /api/v1/jarvis/turns` is the common Android and Windows conversation entry point.

## Request

```json
{
  "conversationUeid": "CON-...",
  "conversationTitle": "Optional title for a new conversation",
  "message": "What is on my agenda?",
  "client": "ANDROID"
}
```

`conversationUeid` is optional. When omitted, ASTRA creates a conversation before storing the user message. `client` is either `ANDROID` or `WINDOWS`.

Every JARVIS endpoint requires a valid `x-astra-user-ueid` identity with the `jarvis:WRITE` permission. The clients pass it through the `ASTRA_USER_UEID` build-time configuration; it is not a substitute for a future signed authentication mechanism.

## Response behaviour

The response uses `JARVIS-TURN-1.0`. It always returns the persisted user message, its conversation UEID and a turn UEID.

- `COMPLETED`: a configured response provider returned an assistant reply, which is persisted as an assistant message.
- `ACCEPTED`: the user turn was safely persisted, but no provider replied. The `assistant.status` and `limitations` fields explain why. A missing provider is always represented as `NOT_CONFIGURED`; no assistant text is fabricated.

Voice payloads, streaming and tool execution are deliberately outside this contract version. They must not be inferred from a client label.

## Foundation safety boundaries

The turn service builds only a bounded, chronological context from the current conversation. The provider contract receives that context plus the versioned JARVIS persona principles. It must not infer access to unrelated conversations, devices, external data or tools.

`POST /api/v1/jarvis/actions/preview` is intentionally non-executing. It produces a traceable `CONFIRMATION_REQUIRED` preview and records an audit event. No desktop or external executor is registered by this foundation.

## Device registration

`POST /api/v1/jarvis/devices/register` records an Android or Windows installation for an authenticated ASTRA identity. It requires the `x-astra-user-ueid` header and the `jarvis:WRITE` permission. The registration stores a client-provided installation identifier and display name, never a device secret. The database migration is `20261011103000_jarvis_device_foundation`.
