# ADR-002: Identity, Device Ownership, and Authorization Boundary

- **Status:** Accepted for the Phase 1 local single-owner deployment; remote session layer deferred to Phase 2
- **Decision:** Treat user identity, authenticated session, device identity, and permission as distinct facts. `x-astra-user-ueid` identifies an actor but is **not** by itself proof of an authenticated remote session.
- **Required request checks:** active user resolved from the supplied identity; route permission; resource ownership for conversation, message, knowledge, and task records. Device registration and automation dispatch remain bound to the registered owner and device. A remote deployment additionally requires a validated session/token layer and transport security.
- **Authorization:** Deny by default for protected data and mutations. Only health probes, the root hello route, and read-only operational metrics are explicitly `@Public()`. Every other controller declares `@RequirePermission`, and ownership is enforced in the service layer rather than only at the route layer.
- **Implemented evidence (2026-11-19):**
  - `IdentityGuard` rejects missing, empty, unknown, inactive, or soft-deleted identities with `401`. Non-HTTP contexts bypass HTTP header checks so WebSocket gateways keep their own protocol authentication.
  - `AuthorizationGuard` enforces `@RequirePermission` metadata on every data-bearing route.
  - `Conversation.ownerUeid` and `KnowledgeSource.ownerUeid` are persisted from the authenticated actor; cross-user reads and writes return `404` to avoid existence disclosure.
  - Automation reads and lifecycle mutations (approve, reject, cancel) require `actorUeid` ownership and return `403` to a non-owner.
  - JARVIS turns propagate the actor into conversation creation, message writes, and context assembly.
  - Development provisioning grants `jarvis:WRITE`, `automation:AUTOMATE`, `conversation:READ/WRITE`, and `knowledge:READ/WRITE`.
  - Two-user live acceptance: 21/21 checks in `docs/qa/phase1-security-acceptance-2026-11-19.json`.
  - Unit coverage: `identity.guard.spec.ts`, `route-security.spec.ts`, conversation/message/knowledge ownership specs, JARVIS actor propagation, automation non-owner denial, and provisioner permissions. Full backend suite: 116 suites / 1,487 tests.
- **Residual risk:** The identity header is a selector, not an authenticator. Until a session/token layer is implemented, ASTRA must not be exposed beyond the local single-owner environment. Desktop WebSocket two-user isolation is unit-covered but not yet exercised with two simultaneously connected real devices.
- **Consequences:** Explicit two-user fixtures and a route matrix are now part of the test suite. Future privileged approver roles or shared-resource semantics must be introduced as deliberate, separately tested policy changes rather than implicit behavior.
