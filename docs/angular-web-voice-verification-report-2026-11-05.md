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
