/// Build-time configuration shared by the desktop JARVIS and automation paths.
///
/// ASTRA_USER_UEID is the canonical desktop identity. ASTRA_ACTOR_UEID remains
/// a compatibility fallback for existing automation-only launch scripts.
class AstraRuntimeConfig {
  const AstraRuntimeConfig._();

  static const _userUeid = String.fromEnvironment('ASTRA_USER_UEID');
  static const _legacyActorUeid = String.fromEnvironment('ASTRA_ACTOR_UEID');

  static final identityUeid = _userUeid.isNotEmpty
      ? _userUeid
      : _legacyActorUeid.isNotEmpty
      ? _legacyActorUeid
      : 'USR-local';

  static const deviceUeid = String.fromEnvironment(
    'ASTRA_DEVICE_UEID',
    defaultValue: 'DEV-local',
  );

  static const apiBaseUrl = String.fromEnvironment(
    'ASTRA_API_BASE_URL',
    defaultValue: 'http://localhost:3000/api/v1',
  );
}
