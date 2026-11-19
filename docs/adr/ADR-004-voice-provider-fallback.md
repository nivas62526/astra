# ADR-004: Voice Provider and Fallback Strategy

- **Status:** Proposed for Phase 1 ratification
- **Decision:** Keep speech recognition, assistant reasoning, and speech synthesis as separate replaceable providers. Voice UI clients may use platform speech recognition and local TTS fallback; backend TTS may use the configured Fish Audio integration. The assistant reasoning provider remains independently selected by configuration.
- **Fallback:** If remote TTS fails or times out, client falls back to platform/browser TTS where available. If voice input is unavailable, typed input remains supported. Provider errors must not be represented as successful speech output.
- **Security/privacy:** Do not log raw audio or credentials by default. Disclose/record provider selection and failures in diagnostics without secrets. Voice-triggered actions still pass through the same FRIDAY policy and device authorization pipeline.
- **Consequences:** Resilient voice UX and provider flexibility; each client/provider combination needs acceptance coverage.
