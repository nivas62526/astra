# ADR-003: Named Agent Routing — JARVIS and FRIDAY

- **Status:** Proposed for Phase 1 ratification
- **Decision:** JARVIS is the reasoning, research, planning, and market-analysis agent. FRIDAY is the local operational coordinator responsible for validating intents, checking policy/device state, coordinating execution, and reporting outcomes.
- **Boundary:** JARVIS may propose actions; FRIDAY validates and coordinates; the trusted desktop/mobile execution component performs only allowlisted operations. Neither agent bypasses identity, authorization, ownership, approval, or audit controls.
- **Provider placement:** JARVIS may use the configured hosted reasoning provider; FRIDAY may use the configured local model. Provider choice is configuration-driven and must not change policy semantics.
- **Consequences:** Clear responsibility separation; routing and handoff events must be observable and testable.
