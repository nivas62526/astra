# ASTRA JARVIS Windows client foundation

This is a thin Windows interface to the same backend endpoint as Android. It
contains no separate AI brain, but it does contain the guarded local executor
for backend-approved desktop automation tasks.

Generate the Windows runner once Flutter Windows desktop support is available:

```powershell
Set-Location "C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\desktop\app"
flutter create --platforms=windows .
flutter pub get
flutter run -d windows \`
  --dart-define=ASTRA_API_BASE_URL=http://localhost:3000/api/v1 \`
  --dart-define=ASTRA_USER_UEID=USR-YOUR-IDENTITY \`
  --dart-define=ASTRA_DEVICE_UEID=JDEV-YOUR-WINDOWS-DEVICE
```

The same `ASTRA_USER_UEID` is used for both JARVIS requests and desktop
automation registration. `ASTRA_ACTOR_UEID` remains supported only as a
compatibility fallback when `ASTRA_USER_UEID` is absent.

The backend must be running. A real assistant response also requires a configured JARVIS provider.

## Desktop automation

The desktop agent registers an owned device over the automation WebSocket and
executes only backend-approved, allowlisted tasks. Every task is persisted and
requires confirmation before dispatch. Current local actions are opening the
reviewed applications (Chrome, WhatsApp, Notepad, Calculator, Paint, and
WordPad), creating a reminder, taking a screenshot, and locking the screen.

WhatsApp uses the Windows Start-menu registration so Store-installed builds
such as WhatsApp Beta work even when no `WhatsApp.exe` execution alias exists.
Message sending, shell commands, arbitrary executables, and arbitrary URLs are
not supported by the desktop agent.
