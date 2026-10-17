# ASTRA mobile voice client

The Android client uses push-to-talk. Speech is recognized on the device, then the final transcript is sent to the shared JARVIS turn endpoint. The client speaks only a persisted assistant reply; it does not turn backend errors or unavailable-provider notices into a fabricated spoken answer.

## Run against a local backend

Start the backend on port 3000, then run an Android emulator with:

```powershell
flutter run --dart-define=ASTRA_API_BASE_URL=http://10.0.2.2:3000/api/v1 --dart-define=ASTRA_USER_UEID=USR-YOUR-IDENTITY
```

For a physical Android phone, replace `10.0.2.2` with the computer's LAN IP. Debug builds permit clear-text HTTP only for this local-development workflow. Use HTTPS for any non-local deployment.

The supplied user UEID must be active and have `jarvis:WRITE`; JARVIS endpoints do not accept anonymous turns.
