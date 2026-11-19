import 'dart:convert';
import 'dart:math';

import 'package:http/http.dart' as http;

import 'astra_session_store.dart';

class AstraPairingException implements Exception {
  const AstraPairingException(this.message);

  final String message;

  @override
  String toString() => message;
}

class AstraPairingResult {
  const AstraPairingResult({
    required this.session,
    required this.pairingUeid,
  });

  factory AstraPairingResult.fromJson(Map<String, dynamic> json) {
    final user = json['user'];
    final device = json['device'];
    final token = json['token'];
    final expiresAt = json['expiresAt'];

    if (user is! Map<String, dynamic> ||
        device is! Map<String, dynamic> ||
        token is! String ||
        expiresAt is! String) {
      throw const AstraPairingException(
        'The ASTRA pairing response was malformed.',
      );
    }

    final parsedExpiry = DateTime.tryParse(expiresAt);
    if (parsedExpiry == null) {
      throw const AstraPairingException(
        'The ASTRA pairing response contained an invalid expiry.',
      );
    }

    return AstraPairingResult(
      session: AstraSession(
        token: token,
        userUeid: user['ueid'] as String? ?? '',
        deviceUeid: device['ueid'] as String? ?? '',
        expiresAt: parsedExpiry,
        displayName: user['displayName'] as String? ??
            user['username'] as String? ??
            'ASTRA user',
        deviceName: device['displayName'] as String? ?? 'Android device',
      ),
      pairingUeid: json['pairingUeid'] as String? ?? '',
    );
  }

  final AstraSession session;
  final String pairingUeid;
}

class AstraPairingApiClient {
  AstraPairingApiClient({
    http.Client? client,
    String? baseUrl,
  })  : _client = client ?? http.Client(),
        _ownsClient = client == null,
        _baseUrl = baseUrl ?? defaultAstraApiBaseUrl;

  static const defaultAstraApiBaseUrl = String.fromEnvironment(
    'ASTRA_API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000/api/v1',
  );

  final http.Client _client;
  final bool _ownsClient;
  final String _baseUrl;

  /// A per-install suggestion for the device id. Production builds should
  /// pass a hardware-backed identifier instead; this fallback keeps the
  /// development pairing flow usable without extra plugins.
  static String suggestedDeviceId() {
    final random = Random.secure();
    final suffix = List.generate(
      8,
      (_) => random.nextInt(16).toRadixString(16),
    ).join();
    return 'astra-android-$suffix';
  }

  Future<AstraPairingResult> claimPairing({
    required String code,
    required String deviceId,
    String displayName = 'ASTRA Android',
  }) async {
    final normalizedCode = code
        .replaceAll(RegExp(r'[^A-Za-z0-9]'), '')
        .toUpperCase();

    if (normalizedCode.length != 8) {
      throw const AstraPairingException(
        'Enter the 8-character pairing code shown on the ASTRA desktop.',
      );
    }

    final response = await _client
        .post(
          Uri.parse('${_normalizedBaseUrl()}/jarvis/devices/pairing/claim'),
          headers: const {'content-type': 'application/json'},
          body: jsonEncode({
            'code': normalizedCode,
            'client': 'ANDROID',
            'deviceId': deviceId,
            'displayName': displayName,
          }),
        )
        .timeout(const Duration(seconds: 15));

    final decoded = _decodeResponse(response);

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw AstraPairingException(
        _messageFrom(decoded, 'The pairing code was rejected.'),
      );
    }

    final data = decoded['data'];
    if (decoded['success'] != true || data is! Map<String, dynamic>) {
      throw const AstraPairingException(
        'The ASTRA backend rejected the pairing claim.',
      );
    }

    final result = AstraPairingResult.fromJson(data);
    AstraSessionStore.instance.set(result.session);
    return result;
  }

  void dispose() {
    if (_ownsClient) {
      _client.close();
    }
  }

  String _normalizedBaseUrl() => _baseUrl.replaceFirst(RegExp(r'/+$'), '');

  Map<String, dynamic> _decodeResponse(http.Response response) {
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) {
        return decoded;
      }
    } on FormatException {
      // A stable error is reported below rather than leaking parser details.
    }
    throw const AstraPairingException(
      'The ASTRA backend returned an invalid pairing response.',
    );
  }

  String _messageFrom(Map<String, dynamic> decoded, String fallback) {
    final message = decoded['message'];
    if (message is String && message.isNotEmpty) {
      return message;
    }
    return fallback;
  }
}
