// Voice controller unit tests.
//
// Platform-dependent features (SpeechToText, FlutterTts) require real device
// testing and are documented as BLOCKED_BY_EXTERNAL_DEPENDENCY in the test matrix.
//
// These tests focus on the testable parts:
//  - JarvisApiClient contract compliance (ANDROID client, conversation continuity)
//  - Error mapping and limitation propagation
//  - State invariants verifiable without platform plugins
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'dart:convert';

import 'package:astra_mobile/jarvis/jarvis_api_client.dart';

void main() {
  group('JarvisApiClient — voice turn contract', () {
    test('submitTurn sends ANDROID client and parses COMPLETED assistant reply', () async {
      final mockHttp = MockClient((request) async {
        expect(request.url.path, contains('/jarvis/turns'));
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['message'], 'Open VS Code');
        expect(body['client'], 'ANDROID');
        expect(body.containsKey('conversationUeid'), isFalse);

        return http.Response(
          jsonEncode({
            'success': true,
            'data': {
              'version': 'JARVIS-TURN-1.0',
              'status': 'COMPLETED',
              'turnUeid': 'JTURN-001',
              'conversationUeid': 'CON-001',
              'userMessage': {'ueid': 'MSG-001', 'role': 'user', 'content': 'Open VS Code'},
              'assistant': {
                'status': 'COMPLETED',
                'provider': 'groq:llama-3.3-70b-versatile',
                'message': {'ueid': 'MSG-002', 'role': 'assistant', 'content': 'Opening VS Code now.'},
              },
              'limitations': [],
            },
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = JarvisApiClient(client: mockHttp, baseUrl: 'http://localhost:3000/api/v1');
      final result = await client.submitTurn(message: 'Open VS Code');

      expect(result.conversationUeid, 'CON-001');
      expect(result.assistant.status, 'COMPLETED');
      expect(result.assistant.message, 'Opening VS Code now.');
      expect(result.limitations, isEmpty);
    });

    test('submitTurn carries conversationUeid for follow-up turns', () async {
      final mockHttp = MockClient((request) async {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['conversationUeid'], 'CON-001');

        return http.Response(
          jsonEncode({
            'success': true,
            'data': {
              'version': 'JARVIS-TURN-1.0',
              'status': 'COMPLETED',
              'turnUeid': 'JTURN-002',
              'conversationUeid': 'CON-001',
              'userMessage': {'ueid': 'MSG-003', 'role': 'user', 'content': 'What else can you do?'},
              'assistant': {
                'status': 'COMPLETED',
                'provider': 'groq:llama-3.3-70b-versatile',
                'message': {'ueid': 'MSG-004', 'role': 'assistant', 'content': 'I can open apps, search files, and answer questions.'},
              },
              'limitations': [],
            },
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = JarvisApiClient(client: mockHttp, baseUrl: 'http://localhost:3000/api/v1');
      final result = await client.submitTurn(
        message: 'What else can you do?',
        conversationUeid: 'CON-001',
      );

      expect(result.conversationUeid, 'CON-001');
      expect(result.assistant.message, contains('open apps'));
    });

    test('submitTurn returns limitations when provider is NOT_CONFIGURED', () async {
      final mockHttp = MockClient((request) async => http.Response(
        jsonEncode({
          'success': true,
          'data': {
            'version': 'JARVIS-TURN-1.0',
            'status': 'ACCEPTED',
            'turnUeid': 'JTURN-003',
            'conversationUeid': 'CON-002',
            'userMessage': {'ueid': 'MSG-005', 'role': 'user', 'content': 'Hello'},
            'assistant': {'status': 'NOT_CONFIGURED', 'provider': null, 'message': null},
            'limitations': ['No JARVIS response provider is configured.'],
          },
        }),
        200,
        headers: {'content-type': 'application/json'},
      ));

      final client = JarvisApiClient(client: mockHttp, baseUrl: 'http://localhost:3000/api/v1');
      final result = await client.submitTurn(message: 'Hello');

      expect(result.assistant.status, 'NOT_CONFIGURED');
      expect(result.assistant.message, isNull);
      expect(result.limitations, isNotEmpty);
      expect(result.limitations.first, contains('No JARVIS'));
    });

    test('submitTurn throws JarvisApiException on HTTP error', () async {
      final mockHttp = MockClient((request) async => http.Response(
        jsonEncode({'success': false, 'message': 'Unauthorized'}),
        401,
        headers: {'content-type': 'application/json'},
      ));

      final client = JarvisApiClient(client: mockHttp, baseUrl: 'http://localhost:3000/api/v1');

      expect(
        () => client.submitTurn(message: 'Hello'),
        throwsA(isA<JarvisApiException>()),
      );
    });

    test('checkHealth returns ready status', () async {
      final mockHttp = MockClient((request) async => http.Response(
        jsonEncode({
          'success': true,
          'data': {
            'status': 'ready',
            'services': {'database': 'connected', 'redis': 'connected'},
          },
        }),
        200,
        headers: {'content-type': 'application/json'},
      ));

      final client = JarvisApiClient(client: mockHttp, baseUrl: 'http://localhost:3000/api/v1');
      final health = await client.checkHealth();

      expect(health.isReady, isTrue);
      expect(health.services['database'], 'connected');
    });
  });
}
