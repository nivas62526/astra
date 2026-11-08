# ASTRA Angular Web Voice Verification

**Date:** 5 November 2026

## Corrected web voice path

The `/astra` Angular experience now has a single authenticated runtime path:

1. Browser microphone input is measured with time-domain RMS samples, rather
   than frequency-bin averages that may remain zero for live speech.
2. Starting or retrying microphone access follows a user click, which lets the
   browser show its microphone permission prompt.
3. Both JARVIS turns and Fish Audio synthesis obtain the actor identity and API
   endpoint from one local-only runtime configuration file.
4. The Fish Audio request uses the same `x-astra-user-ueid` identity header as
   the JARVIS turn request.

`frontend/web/public/astra-runtime-config.js` is intentionally ignored. Copy
`astra-runtime-config.example.js`, set an already-authorized active user UEID,
and do not commit the resulting local file.

## Local backend correction

The reproducible Docker foundation publishes PostgreSQL on port `5433`, while
the local backend configuration referenced port `5432`. That caused the
backend to validate the browser identity against a different database. Use
`npm run start:foundation` from `backend` for the Docker foundation stack. The
launcher applies the `5433` connection only to its child process and never
prints or changes the local database credential.

## Evidence obtained

- `GET /api/v1/health/ready` returned ready with PostgreSQL, MongoDB, Redis,
  and Qdrant available.
- An authenticated browser-origin JARVIS turn returned the expected response
  from the configured provider.
- An authenticated Fish Audio request returned a non-empty MP3 with a valid
  MP3 frame signature.
- `npm run build` in `frontend/web` completed successfully. The existing
  initial-bundle budget warning remains separate from this voice change.

## Required human confirmation

After refreshing the Angular app, click the ASTRA surface, select **Allow** at
the browser microphone prompt, and speak. The debug panel should show
`MIC: ACTIVE`, a changing non-zero `MIC LEVEL`, then `STT: HEARING` or
`STT: FINAL`. Confirm that the spoken Fish Audio reply is audible before
claiming an end-to-end microphone-to-speaker pass. If the level stays at zero
after permission is granted, select the intended microphone in the browser or
Windows **Sound > Input** settings; that is a device-routing issue rather than
an application authentication failure.

## Browser speech-recognition correction

The original `/astra` and `/assistant` screens had no transcription fallback:
they depended only on the browser-specific `SpeechRecognition` /
`webkitSpeechRecognition` API. Browsers that do not expose that API therefore
left ASTRA text-only even when microphone access itself was available.

Both screens now preserve that browser API as a fast path and fall back to an
explicit short `MediaRecorder` recording when it is absent or fails. On the
second click (or after 15 seconds), the client sends the recording to the
permission-protected `POST /api/v1/jarvis/transcriptions` endpoint. The
backend accepts only bounded, supported audio uploads in memory, forwards the
recording to the already configured Groq speech-to-text service, and does not
persist the recording. The endpoint requires `jarvis:WRITE`; an
unauthenticated request was verified to return HTTP 401.

To use the fallback, refresh `/astra`, click the ASTRA surface once, speak,
then click the surface again to submit the recording. The debug panel changes
from `RECORDING` to `TRANSCRIBING`, then shows the final transcript before the
normal JARVIS response and Fish Audio reply.

## Camera and gesture isolation (8 November 2026)

### Root cause

The camera was started automatically when `/astra` loaded. Its so-called hand
recognition was not a trained recognizer: it used skin-colour segmentation,
pixel area, and simple motion thresholds. A stationary area above the
threshold was classified as `OPEN HAND`, which repeatedly triggered a
hard-coded spoken response (`Hand recognized. Systems standing by.`). Other
hard-coded candidates could also initiate navigation. Those gesture actions
could overwrite the visual voice state and compete with a live voice turn,
which made it appear that the microphone had stopped when the camera was on.

The microphone and camera use separate browser media streams; this was a
control-flow/state collision, not a deliberate sharing of a microphone with
the camera.

### Correction

- The camera is no longer started automatically. After the initial microphone
  click, ASTRA accepts **turn on camera**, **turn off camera**, **enable
  gestures**, and **disable gestures** as local voice commands. The visible
  **CAMERA** and **GESTURES** controls are only a browser-permission and
  recovery fallback.
- **GESTURES** is separately disabled by default, requires an active preview,
  and is explicitly labelled *visual only*.
- No gesture can speak, invoke JARVIS, navigate, or execute a desktop action.
  A candidate only draws visual feedback and writes a diagnostic message.
- Static `OPEN HAND` and `FIST` rules were removed. The remaining experimental
  colour/motion heuristic only emits stricter movement candidates; it is not
  presented as reliable hand recognition.
- Frame analysis pauses and clears its overlay while ASTRA is listening,
  waiting for JARVIS, or speaking. A final browser speech-recognition result
  closes that recognition turn before ASTRA responds, preventing its own
  speaker output from becoming the next command.

### Verification

- `npm run build` in `frontend/web`: **passed**. The pre-existing initial
  bundle-budget warning remains (551.80 kB versus a 500 kB warning budget).
- `npm test -- --watch=false` in `frontend/web`: **28 passed, 17 files**.
  This includes regression coverage that scanning is opt-in, gesture feedback
  never speaks or navigates, an active voice turn suppresses gesture feedback,
  and natural voice forms such as `camera on` and `turn the camera off` route
  to the intended local controls.

### Required device confirmation

Refresh `/astra`, click the ASTRA surface, and say **turn on camera**. Leave
gestures off and speak a normal request. The debug panel should show a changing
`MIC LEVEL` and a final transcript exactly as it does with the camera off. Then
optionally say **enable gestures**: a candidate may appear in the preview, but
it must never speak or navigate, and speaking must immediately take priority.
If the browser requires a first camera approval, use **CAMERA** once to grant
that browser permission, then continue using voice. This final physical
microphone-and-speaker check remains necessary before declaring the
camera-plus-voice loop end-to-end verified.
