import 'dart:convert';

import 'package:http/http.dart' as http;

import '../auth/astra_session_store.dart';

class JarvisApiException implements Exception {
  const JarvisApiException(this.message);

  final String message;

  @override
  String toString() => message;
}

class JarvisAssistantResponse {
  const JarvisAssistantResponse({
    required this.status,
    required this.message,
  });

  final String status;
  final String? message;
}

class AstraHealth {
  const AstraHealth({
    required this.status,
    required this.services,
  });

  factory AstraHealth.fromJson(Map<String, dynamic> json) {
    final services = json['services'];
    return AstraHealth(
      status: json['status'] as String? ?? 'unknown',
      services: services is Map<String, dynamic>
          ? services.map((key, value) => MapEntry(key, value.toString()))
          : const {},
    );
  }

  final String status;
  final Map<String, String> services;

  bool get isReady => status == 'ready';
}

class JarvisTurnResponse {
  const JarvisTurnResponse({
    required this.conversationUeid,
    required this.assistant,
    required this.limitations,
  });

  factory JarvisTurnResponse.fromJson(Map<String, dynamic> json) {
    final assistant = json['assistant'];
    if (assistant is! Map<String, dynamic>) {
      throw const JarvisApiException('The JARVIS response was malformed.');
    }

    final assistantMessage = assistant['message'];
    return JarvisTurnResponse(
      conversationUeid: json['conversationUeid'] as String,
      assistant: JarvisAssistantResponse(
        status: assistant['status'] as String,
        message: assistantMessage is Map<String, dynamic>
            ? assistantMessage['content'] as String?
            : null,
      ),
      limitations: (json['limitations'] as List<dynamic>? ?? const [])
          .whereType<String>()
          .toList(growable: false),
    );
  }

  final String conversationUeid;
  final JarvisAssistantResponse assistant;
  final List<String> limitations;
}

class JarvisApiClient {
  JarvisApiClient({
    http.Client? client,
    String? baseUrl,
  })  : _client = client ?? http.Client(),
        _ownsClient = client == null,
        _baseUrl = baseUrl ?? defaultJarvisApiBaseUrl;

  static const defaultJarvisApiBaseUrl = String.fromEnvironment(
    'ASTRA_API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000/api/v1',
  );
  static const userUeid = String.fromEnvironment('ASTRA_USER_UEID');

  final http.Client _client;
  final bool _ownsClient;
  final String _baseUrl;

  String get baseUrl => _baseUrl;

  Future<AstraHealth> checkHealth() async {
    final response = await _client
        .get(Uri.parse('${_normalizedBaseUrl()}/health'))
        .timeout(const Duration(seconds: 10));

    final decoded = _decodeResponse(response);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw JarvisApiException(_messageFrom(decoded, 'ASTRA health check failed.'));
    }

    final data = decoded['data'];
    if (decoded['success'] != true || data is! Map<String, dynamic>) {
      throw const JarvisApiException('The ASTRA health response was malformed.');
    }

    return AstraHealth.fromJson(data);
  }

  Future<JarvisTurnResponse> submitTurn({
    required String message,
    String? conversationUeid,
  }) async {
    final response = await _client
        .post(
          Uri.parse('${_normalizedBaseUrl()}/jarvis/turns'),
          headers: _headers(),
          body: jsonEncode({
            'conversationUeid': conversationUeid,
            'message': message,
            'client': 'ANDROID',
          }..removeWhere((key, value) => value == null)),
        )
        .timeout(const Duration(seconds: 15));

    final decoded = _decodeResponse(response);

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw JarvisApiException(
        _messageFrom(decoded, 'The ASTRA backend could not process the voice turn.'),
      );
    }

    final data = decoded['data'];
    if (decoded['success'] != true || data is! Map<String, dynamic>) {
      throw const JarvisApiException('The ASTRA backend rejected the voice turn.');
    }

    return JarvisTurnResponse.fromJson(data);
  }

  void dispose() {
    if (_ownsClient) {
      _client.close();
    }
  }

  String _normalizedBaseUrl() => _baseUrl.replaceFirst(RegExp(r'/+$'), '');

  Map<String, String> _headers() {
    final token = AstraSessionStore.instance.token;
    return {
      'content-type': 'application/json',
      if (token != null)
        'authorization': 'Bearer $token'
      else if (userUeid.isNotEmpty)
        'x-astra-user-ueid': userUeid,
    };
  }

  Map<String, dynamic> _decodeResponse(http.Response response) {
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) {
        return decoded;
      }
    } on FormatException {
      // The API client reports a stable error below instead of leaking a parser error.
    }
    throw const JarvisApiException('The ASTRA backend returned an invalid response.');
  }

  String _messageFrom(Map<String, dynamic> decoded, String fallback) {
    final message = decoded['message'];
    if (message is String && message.isNotEmpty) {
      return message;
    }
    return fallback;
  }
}
