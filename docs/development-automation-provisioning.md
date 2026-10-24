# Local desktop automation provisioning

The initial ASTRA migration creates the identity, role, permission, and device
tables but intentionally does not create a user or administrator. Local
desktop automation verification therefore needs a controlled development
bootstrap before a Work Buddy client can register.

The development-only command creates or refreshes one active user selected by
the operator, grants a dedicated local role containing only `jarvis:WRITE`
and `automation:AUTOMATE`, and registers one Windows installation through
the existing `JarvisDeviceService`. It writes audit records for both the
device registration and the provisioning event, then resolves the identity to
verify the two permissions.

It cannot run with `NODE_ENV=production` and requires a literal confirmation
environment value. It has no HTTP endpoint and does not create credentials.
The returned UEIDs identify the local actor and device; they are build-time
configuration values for Work Buddy, not secrets.

## Run after explicit approval

From `backend`, provide operator-chosen values that identify the person and
the specific Windows installation:

```powershell
npm run build
$env:ASTRA_DEV_PROVISION_CONFIRM = 'PROVISION_LOCAL_DEVELOPMENT_AUTOMATION'
npm run provision:dev-automation -- desktop.verifier "Desktop Verifier" "windows-installation-001" "Local Windows"
```

The command prints `actorUeid` and `deviceUeid`. Build Work Buddy with them:

```powershell
flutter build windows --release --dart-define=ASTRA_ACTOR_UEID=<actorUeid> --dart-define=ASTRA_DEVICE_UEID=<deviceUeid>
```

Do not use this command for shared, staging, or production environments. A
signed user-authentication mechanism remains necessary before this header-based
identity model is suitable outside controlled local development.
