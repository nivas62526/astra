import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'astra_runtime_config.dart';

class JarvisDesktopClient {
  JarvisDesktopClient({http.Client? client, String? baseUrl})
    : _client = client ?? http.Client(),
      _baseUrl = baseUrl ?? defaultBaseUrl;

  static const defaultBaseUrl = AstraRuntimeConfig.apiBaseUrl;
  static final userUeid = AstraRuntimeConfig.identityUeid;

  final http.Client _client;
  final String _baseUrl;

  Future<JarvisDesktopTurn> submit(
    String message, {
    String? conversationUeid,
  }) async {
    final response = await _client
        .post(
          Uri.parse(
            '${_baseUrl.replaceFirst(RegExp(r'/+$'), '')}/jarvis/turns',
          ),
          headers: {
            'content-type': 'application/json',
            if (userUeid.isNotEmpty) 'x-astra-user-ueid': userUeid,
          },
          body: jsonEncode(
            {
              'conversationUeid': conversationUeid,
              'message': message,
              'client': 'WINDOWS',
            }..removeWhere((key, value) => value == null),
          ),
        )
        .timeout(const Duration(seconds: 15));
    final body = jsonDecode(response.body);
    if (response.statusCode < 200 ||
        response.statusCode >= 300 ||
        body is! Map<String, dynamic> ||
        body['success'] != true) {
      throw StateError('JARVIS backend request failed.');
    }
    final data = body['data'] as Map<String, dynamic>;
    final assistant = data['assistant'] as Map<String, dynamic>;
    return JarvisDesktopTurn(
      conversationUeid: data['conversationUeid'] as String,
      assistantReply:
          (assistant['message'] as Map<String, dynamic>?)?['content']
              as String?,
    );
  }

  /// Fetch Fish Audio TTS speech from the backend.
  /// Returns the raw MP3 bytes or null if TTS is unavailable.
  Future<Uint8List?> fetchSpeechAudio(String text) async {
    try {
      final response = await _client
          .post(
            Uri.parse(
              '${_baseUrl.replaceFirst(RegExp(r'/+$'), '')}/jarvis/tts',
            ),
            headers: {
              'content-type': 'application/json',
              if (userUeid.isNotEmpty) 'x-astra-user-ueid': userUeid,
            },
            body: jsonEncode({'text': text}),
          )
          .timeout(const Duration(seconds: 30));

      if (response.statusCode == 200 &&
          response.headers['content-type']?.contains('audio') == true) {
        return response.bodyBytes;
      }
      // TTS unavailable — caller should fall back to platform TTS.
      return null;
    } catch (_) {
      return null;
    }
  }
}

class JarvisDesktopTurn {
  const JarvisDesktopTurn({
    required this.conversationUeid,
    required this.assistantReply,
  });

  final String conversationUeid;
  final String? assistantReply;
}
