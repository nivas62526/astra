import 'dart:convert';

import 'package:astra_mobile/auth/astra_pairing_api_client.dart';
import 'package:astra_mobile/auth/astra_session_store.dart';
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

  test('claims a pairing code and stores the device-bound session', () async {
    late http.BaseRequest capturedRequest;
    final client = _RecordingClient((request) async {
      capturedRequest = request;
      return http.StreamedResponse(
        Stream.value(
          utf8.encode(
            jsonEncode({
              'success': true,
              'data': {
                'token': 'ast_test-session-token',
                'expiresAt': '2026-11-20T00:00:00.000Z',
                'user': {
                  'ueid': 'USR-OWNER',
                  'username': 'owner',
                  'displayName': 'Owner',
                },
                'device': {
                  'ueid': 'JDEV-PHONE',
                  'client': 'ANDROID',
                  'deviceId': 'astra-android-0001',
                  'displayName': 'Pixel',
                },
              },
            }),
          ),
        ),
        201,
      );
    });
    final api = AstraPairingApiClient(
      client: client,
      baseUrl: 'https://astra.test/api/v1/',
    );

    final result = await api.claimPairing(
      code: 'abcd-efgh',
      deviceId: 'astra-android-0001',
      displayName: 'Pixel',
    );

    expect(
      capturedRequest.url.toString(),
      'https://astra.test/api/v1/jarvis/devices/pairing/claim',
    );
    expect(
      jsonDecode((capturedRequest as http.Request).body),
      {
        'code': 'ABCDEFGH',
        'client': 'ANDROID',
        'deviceId': 'astra-android-0001',
        'displayName': 'Pixel',
      },
    );
    expect(result.session.displayName, 'Owner');
    expect(result.session.deviceUeid, 'JDEV-PHONE');
    expect(AstraSessionStore.instance.token, 'ast_test-session-token');
    expect(AstraSessionStore.instance.isPaired, isTrue);
  });

  test('rejects a code without eight usable characters before calling the backend', () async {
    final api = AstraPairingApiClient(
      client: _RecordingClient((_) async => fail('HTTP must not be called')),
      baseUrl: 'https://astra.test/api/v1',
    );

    await expectLater(
      api.claimPairing(code: 'ABC', deviceId: 'astra-android-0001'),
      throwsA(isA<AstraPairingException>()),
    );
  });

  test('surfaces the backend pairing error without storing a session', () async {
    final client = _RecordingClient((_) async {
      return http.StreamedResponse(
        Stream.value(
          utf8.encode(
            jsonEncode({
              'success': false,
              'message': 'The pairing code is invalid or expired.',
            }),
          ),
        ),
        401,
      );
    });
    final api = AstraPairingApiClient(
      client: client,
      baseUrl: 'https://astra.test/api/v1',
    );

    await expectLater(
      api.claimPairing(code: 'ABCD-EFGH', deviceId: 'astra-android-0001'),
      throwsA(
        isA<AstraPairingException>().having(
          (error) => error.message,
          'message',
          'The pairing code is invalid or expired.',
        ),
      ),
    );
    expect(AstraSessionStore.instance.isPaired, isFalse);
  });
}
