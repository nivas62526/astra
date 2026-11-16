# ASTRA Named Assistant Runtime

## Purpose

ASTRA is the product interface. JARVIS and FRIDAY are separate named assistants with fixed model routes. A request must remain with the assistant that the user addressed; an unavailable assistant reports its own failure and never silently uses the other assistant's model.

## Fixed routing

| Spoken or typed address | Assistant | Provider | Configuration prefix |
| --- | --- | --- | --- |
| `JARVIS, ...` or `hey JARVIS ...` | JARVIS | Groq | `JARVIS_GROQ_` |
| `FRIDAY, ...` or `hey FRIDAY ...` | FRIDAY | local Ollama | `FRIDAY_OLLAMA_` |

The Angular voice surface defaults to JARVIS only until the user explicitly says FRIDAY. An unaddressed follow-up remains with the most recently selected assistant. The spoken name is removed before the request is sent to the selected model.

## Conversation isolation

New conversations are tagged with `ASTRA_AGENT:JARVIS` or `ASTRA_AGENT:FRIDAY` using the existing `Conversation.source` and `Message.source` fields. This requires no database migration.

The backend rejects attempts to reuse a tagged conversation with the other assistant. Untagged legacy conversations remain JARVIS-only; start a new conversation to use FRIDAY. Agent identity is included in the response contract, audit metadata, and `jarvis.turn.*` events.

## Configure the backend

Set the following values in `backend/.env`. Keep API keys out of source control.

```dotenv
# JARVIS - Groq
JARVIS_GROQ_API_KEY=replace-with-a-valid-key
JARVIS_GROQ_MODEL=llama-3.3-70b-versatile
JARVIS_GROQ_BASE_URL=https://api.groq.com/openai/v1
JARVIS_GROQ_TIMEOUT_MS=30000

# FRIDAY - local Ollama
FRIDAY_OLLAMA_MODEL=qwen3:8b
FRIDAY_OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
FRIDAY_OLLAMA_TIMEOUT_MS=90000

# Browser-recording transcription - Groq, independent from response routing
SPEECH_TO_TEXT_GROQ_API_KEY=replace-with-a-valid-key
SPEECH_TO_TEXT_GROQ_MODEL=whisper-large-v3-turbo
SPEECH_TO_TEXT_GROQ_BASE_URL=https://api.groq.com/openai/v1
SPEECH_TO_TEXT_TIMEOUT_MS=30000
```

For migration only, existing `AI_*` Groq values are mapped to JARVIS and speech-to-text, while existing `AI_*` Ollama values are mapped to FRIDAY. New deployments should use the named settings above. `AI_PROVIDER` no longer selects an assistant at runtime.

## Start and verify

1. Confirm the local FRIDAY model is installed:

   ```powershell
   ollama list
   ```

   The configured `FRIDAY_OLLAMA_MODEL` must appear. Start the Ollama service if it is not already running.

2. Restart the backend after configuration changes:

   ```powershell
   Set-Location "C:\ASTRA-MIGRATION-RECEIVED\ASTRA\backend"
   npm run start:dev
   ```

3. Start the web client, open `/astra`, allow the microphone once, and test in this order:

   - `JARVIS, say hello.` Verify a Groq response and a JARVIS-labelled transcript.
   - `FRIDAY, say hello.` Verify an Ollama response and a FRIDAY-labelled transcript.
   - `What did I just ask?` Verify it stays with FRIDAY.
   - `JARVIS, what did I just ask?` Verify it starts or resumes only the JARVIS conversation.
   - Stop Ollama temporarily and say `FRIDAY, say hello.` Verify the response reports FRIDAY unavailable. It must not return a Groq response.

## Voice and camera behavior

Speech recognition accepts normal final transcripts; it does not require saying ASTRA. Camera preview and optional gesture scanning are local features. They pause visual processing while a voice turn is active, and gestures are visual feedback only: no gesture can execute a command.

Voice commands can control camera preview after the browser's first permission prompt is accepted, for example `JARVIS, turn on camera` and `FRIDAY, turn off camera`. Browser permission cannot be granted programmatically.

## Operational notes

- A Groq pause, invalid key, rate limit, or outage affects JARVIS and speech-to-text only; it does not route JARVIS to Ollama.
- Ollama model loading can take longer on a cold local machine. FRIDAY has a 90-second default timeout, but repeated timeouts should be diagnosed through Ollama service logs, RAM/CPU availability, and the configured model size.
- Fish Audio TTS is independent of both response agents. The web client falls back to browser speech synthesis when Fish Audio is unavailable or does not begin within 12 seconds.
- No credentials, generated audio, or browser microphone recordings are persisted by this routing change.
