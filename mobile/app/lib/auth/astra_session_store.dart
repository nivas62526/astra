/// In-memory record of the device-bound session issued by a successful
/// pairing claim. The bearer token is never persisted to disk, logged, or
/// included in diagnostics; closing the app requires pairing again.
class AstraSession {
  const AstraSession({
    required this.token,
    required this.userUeid,
    required this.deviceUeid,
    required this.expiresAt,
    required this.displayName,
    required this.deviceName,
  });

  final String token;
  final String userUeid;
  final String deviceUeid;
  final DateTime expiresAt;
  final String displayName;
  final String deviceName;

  bool get isExpired => DateTime.now().isAfter(expiresAt);
}

class AstraSessionStore {
  AstraSessionStore._();

  static final AstraSessionStore instance = AstraSessionStore._();

  AstraSession? _session;

  AstraSession? get session => _session?.isExpired == true ? null : _session;

  String? get token => session?.token;

  bool get isPaired => session != null;

  void set(AstraSession value) {
    _session = value;
  }

  void clear() {
    _session = null;
  }
}
