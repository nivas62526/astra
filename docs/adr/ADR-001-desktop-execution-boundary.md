# ADR-001: Desktop Execution Boundary

- **Status:** Proposed for Phase 1 ratification
- **Decision:** The desktop agent is the only component permitted to perform local OS actions. JARVIS/LLM output is an untrusted intent proposal, never executable shell/code.
- **Policy:** Requests must map to a versioned, explicit action allowlist; validate parameters, actor, device ownership, permission, target, and policy before dispatch. Reject unknown actions and extra parameters. Return preview/approval where policy requires it. Execution reports must correlate to a registered task and authenticated device session.
- **Safety:** No arbitrary PowerShell, shell, script, or unrestricted filesystem execution from model output. `LOCK_SCREEN` remains disabled until separately approved. Capture audit events for proposal, policy decision, dispatch, result, and failure.
- **Consequences:** Slightly more implementation work; substantially reduces prompt-injection and arbitrary-command risk. New OS capabilities require reviewed allowlist and tests.
