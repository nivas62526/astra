# ASTRA JARVIS Windows client foundation

This is a thin Windows interface to the same backend endpoint as Android. It contains no separate AI brain and no local automation executor.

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
