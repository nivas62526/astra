import 'dart:convert';

import 'package:astra_mobile/auth/astra_session_store.dart';
import 'package:astra_mobile/jarvis/jarvis_api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _RecordingClient extends http.BaseClient {
  _RecordingClient(this.handler);

  final Future<http.StreamedResponse> Function(http.BaseRequest request) handler;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) => handler(request);
}

void main() {
  setUp(() => AstraSessionStore.instance.clear());
  tearDown(() => AstraSessionStore.instance.clear());

  test('submits the Android JARVIS turn contract and reads an assistant reply', () async {
    late http.BaseRequest capturedRequest;
    final client = _RecordingClient((request) async {
      capturedRequest = request;
      return http.StreamedResponse(
        Stream.value(
          utf8.encode(
            jsonEncode({
              'success': true,
              'data': {
                'conversationUeid': 'CON-001',
                'assistant': {
                  'status': 'COMPLETED',
                  'message': {'content': 'Good morning.'},
                },
                'limitations': [],
              },
            }),
          ),
        ),
        201,
      );
    });
    final api = JarvisApiClient(
      client: client,
      baseUrl: 'https://astra.test/api/v1',
    );

    final result = await api.submitTurn(message: 'Good morning');

    expect(capturedRequest.url.toString(), 'https://astra.test/api/v1/jarvis/turns');
    expect(
      jsonDecode((capturedRequest as http.Request).body),
      {'message': 'Good morning', 'client': 'ANDROID'},
    );
    expect(result.conversationUeid, 'CON-001');
    expect(result.assistant.message, 'Good morning.');
  });

  test('uses the paired device bearer session instead of the development header', () async {
    AstraSessionStore.instance.set(
      AstraSession(
        token: 'ast_device-session',
        userUeid: 'USR-OWNER',
        deviceUeid: 'JDEV-PHONE',
        expiresAt: DateTime.now().add(const Duration(hours: 1)),
        displayName: 'Owner',
        deviceName: 'Pixel',
      ),
    );

    late http.BaseRequest capturedRequest;
    final client = _RecordingClient((request) async {
      capturedRequest = request;
      return http.StreamedResponse(
        Stream.value(
          utf8.encode(
            jsonEncode({
              'success': true,
              'data': {
                'conversationUeid': 'CON-002',
                'assistant': {
                  'status': 'COMPLETED',
                  'message': {'content': 'Paired reply.'},
                },
                'limitations': [],
              },
            }),
          ),
        ),
        201,
      );
    });
    final api = JarvisApiClient(
      client: client,
      baseUrl: 'https://astra.test/api/v1',
    );

    await api.submitTurn(message: 'Hello');

    expect(
      capturedRequest.headers['authorization'],
      'Bearer ast_device-session',
    );
    expect(capturedRequest.headers.containsKey('x-astra-user-ueid'), isFalse);
  });
}
