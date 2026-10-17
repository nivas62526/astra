import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:web_socket_channel/web_socket_channel.dart';

/// ASTRA Automation WebSocket client for the desktop agent.
///
/// Protocol (matches backend desktop-channel.types.ts):
///  Inbound  (from backend): DISPATCH, ERROR, DISPATCH_ACK
///  Outbound (to backend):   REGISTER, EXECUTION_REPORT
///
/// Safety boundary: only permitted [allowedActions] can execute.
/// All other action types are rejected and reported as failed without execution.
class AutomationDispatchClient {
  AutomationDispatchClient({
    required this.actorUeid,
    required this.deviceUeid,
    String? wsBaseUrl,
  }) : _wsBaseUrl = (wsBaseUrl ??
                const String.fromEnvironment(
                  'ASTRA_WS_BASE_URL',
                  defaultValue: 'ws://localhost:3000',
                ))
            .replaceFirst(RegExp(r'/+$'), '');

  final String actorUeid;
  final String deviceUeid;
  final String _wsBaseUrl;

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _sub;
  bool _registered = false;
  bool _disposed = false;
  int _reconnectDelaySec = 2;

  /// Actions this agent is permitted to execute locally.
  static const List<String> allowedActions = [
    'LOCK_SCREEN',
    'TAKE_SCREENSHOT',
    'CREATE_REMINDER',
    'OPEN_APPLICATION',
  ];

  // Public API ------------------------------------------------------------------

  Future<void> connect() async {
    if (_disposed) return;
    try {
      final uri = Uri.parse('$_wsBaseUrl/ws/automation');
      _channel = WebSocketChannel.connect(uri);
      _sub = _channel!.stream.listen(
        _onMessage,
        onDone: _onDisconnect,
        onError: _onError,
        cancelOnError: false,
      );
      _sendRegister();
    } catch (e) {
      _log('connect() error: $e');
      _scheduleReconnect();
    }
  }

  void dispose() {
    _disposed = true;
    _sub?.cancel();
    _channel?.sink.close();
  }

  // Message router --------------------------------------------------------------

  void _onMessage(dynamic raw) {
    late Map<String, dynamic> envelope;
    try {
      envelope = jsonDecode(raw as String) as Map<String, dynamic>;
    } catch (_) {
      _log('Received non-JSON message — ignoring');
      return;
    }

    final type = envelope['type'] as String?;
    final correlationId = envelope['correlationId'] as String?;
    final payload = envelope['payload'] as Map<String, dynamic>?;

    switch (type) {
      case 'DISPATCH_ACK':
        _registered = true;
        _reconnectDelaySec = 2;
        _log('Registered successfully as device=$deviceUeid');
        break;
      case 'DISPATCH':
        _handleDispatch(payload ?? {}, correlationId);
        break;
      case 'ERROR':
        final code = (payload?['code'] ?? 'UNKNOWN').toString();
        final msg = (payload?['message'] ?? '').toString();
        _log('Server error — code=$code msg=$msg');
        if (!_registered) _scheduleReconnect(delaySeconds: 30);
        break;
      default:
        _log('Unknown message type: $type');
    }
  }

  void _onDisconnect() {
    _registered = false;
    _log('WebSocket disconnected — scheduling reconnect');
    _scheduleReconnect();
  }

  void _onError(dynamic error) {
    _registered = false;
    _log('WebSocket error: $error');
    _scheduleReconnect();
  }

  // DISPATCH handler ------------------------------------------------------------

  void _handleDispatch(Map<String, dynamic> payload, String? correlationId) {
    final taskUeid = payload['taskUeid'] as String?;
    final executionUeid = payload['executionUeid'] as String?;
    final actionType = payload['actionType'] as String?;
    final parameters = (payload['parameters'] as Map<String, dynamic>?) ?? {};

    if (taskUeid == null || executionUeid == null || actionType == null) {
      _log('DISPATCH missing required fields — dropping');
      return;
    }

    if (!allowedActions.contains(actionType)) {
      _log('Action $actionType not permitted on this device');
      _sendReport(
        taskUeid: taskUeid,
        executionUeid: executionUeid,
        success: false,
        failureReason: 'Action "$actionType" is not permitted on this device.',
        errorCode: 'ACTION_NOT_PERMITTED',
        correlationId: correlationId,
      );
      return;
    }

    _log('DISPATCH $actionType  task=$taskUeid  exec=$executionUeid');

    _executeAction(actionType, parameters).then((result) {
      _sendReport(
        taskUeid: taskUeid,
        executionUeid: executionUeid,
        success: result.success,
        output: result.output,
        failureReason: result.failureReason,
        errorCode: result.errorCode,
        correlationId: correlationId,
      );
    }).catchError((Object e) {
      _sendReport(
        taskUeid: taskUeid,
        executionUeid: executionUeid,
        success: false,
        failureReason: 'Unexpected error: $e',
        errorCode: 'EXECUTION_EXCEPTION',
        correlationId: correlationId,
      );
    });
  }

  // Action executor -------------------------------------------------------------

  Future<_ActionResult> _executeAction(
    String actionType,
    Map<String, dynamic> parameters,
  ) async {
    switch (actionType) {
      case 'LOCK_SCREEN':
        return _lockScreen();
      case 'TAKE_SCREENSHOT':
        return _takeScreenshot(parameters);
      case 'CREATE_REMINDER':
        return _createReminder(parameters);
      case 'OPEN_APPLICATION':
        return _openApplication(parameters);
      default:
        return _ActionResult.failure('No handler for action $actionType', 'NO_HANDLER');
    }
  }

  Future<_ActionResult> _lockScreen() async {
    if (!Platform.isWindows) {
      return _ActionResult.failure('LOCK_SCREEN only supported on Windows.', 'PLATFORM_NOT_SUPPORTED');
    }
    try {
      await Process.run('rundll32.exe', ['user32.dll,LockWorkStation']);
      return _ActionResult.success({'action': 'LOCK_SCREEN', 'timestamp': DateTime.now().toIso8601String()});
    } catch (e) {
      return _ActionResult.failure('Lock failed: $e', 'LOCK_FAILED');
    }
  }

  Future<_ActionResult> _takeScreenshot(Map<String, dynamic> parameters) async {
    if (!Platform.isWindows) {
      return _ActionResult.failure('TAKE_SCREENSHOT only supported on Windows.', 'PLATFORM_NOT_SUPPORTED');
    }
    final dir = Directory.systemTemp.path;
    final ts = DateTime.now().millisecondsSinceEpoch;
    final outputPath = '$dir${Platform.pathSeparator}astra_screenshot_$ts.png';
    try {
      await Process.run('powershell', [
        '-NonInteractive', '-Command',
        'Add-Type -AssemblyName System.Windows.Forms; '
        r'$s=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; '
        r'$bmp=New-Object System.Drawing.Bitmap($s.Width,$s.Height); '
        r'$g=[System.Drawing.Graphics]::FromImage($bmp); '
        r'$g.CopyFromScreen(0,0,0,0,$bmp.Size); '
        '\$bmp.Save("$outputPath"); '
        r'$g.Dispose(); $bmp.Dispose()',
      ]);
      return _ActionResult.success({'savedTo': outputPath, 'timestamp': DateTime.now().toIso8601String()});
    } catch (e) {
      return _ActionResult.failure('Screenshot failed: $e', 'SCREENSHOT_FAILED');
    }
  }

  Future<_ActionResult> _createReminder(Map<String, dynamic> parameters) async {
    final message = (parameters['message'] as String?) ?? 'ASTRA reminder';
    final dueAt = (parameters['dueAt'] as String?) ??
        DateTime.now().add(const Duration(minutes: 5)).toIso8601String();
    final dir = Directory.systemTemp.path;
    final ts = DateTime.now().millisecondsSinceEpoch;
    final file = File('$dir${Platform.pathSeparator}astra_reminder_$ts.txt');
    await file.writeAsString('[$dueAt] $message\n');
    return _ActionResult.success({'reminderFile': file.path, 'message': message, 'dueAt': dueAt});
  }

  Future<_ActionResult> _openApplication(Map<String, dynamic> parameters) async {
    final app = (parameters['app'] as String?) ?? '';
    if (app.isEmpty) {
      return _ActionResult.failure('app parameter is required.', 'MISSING_PARAMETER');
    }
    const allowedApps = {'notepad', 'calculator', 'mspaint', 'wordpad'};
    if (!allowedApps.contains(app.toLowerCase())) {
      return _ActionResult.failure('"$app" is not in the allowed application list.', 'APP_NOT_ALLOWED');
    }
    if (!Platform.isWindows) {
      return _ActionResult.failure('OPEN_APPLICATION only supported on Windows.', 'PLATFORM_NOT_SUPPORTED');
    }
    try {
      await Process.run('cmd', ['/c', 'start', '', app]);
      return _ActionResult.success({'launched': app, 'timestamp': DateTime.now().toIso8601String()});
    } catch (e) {
      return _ActionResult.failure('Failed to launch app: $e', 'LAUNCH_FAILED');
    }
  }

  // Wire helpers ----------------------------------------------------------------

  void _sendRegister() {
    _send({
      'type': 'REGISTER',
      'correlationId': 'reg-${DateTime.now().millisecondsSinceEpoch}',
      'payload': {
        'actorUeid': actorUeid,
        'deviceUeid': deviceUeid,
        'supportedActions': allowedActions,
      },
    });
  }

  void _sendReport({
    required String taskUeid,
    required String executionUeid,
    required bool success,
    Map<String, dynamic>? output,
    String? failureReason,
    String? errorCode,
    String? correlationId,
  }) {
    final payload = <String, dynamic>{
      'taskUeid': taskUeid,
      'executionUeid': executionUeid,
      'success': success,
    };
    if (output != null) payload['output'] = output;
    if (failureReason != null) payload['failureReason'] = failureReason;
    if (errorCode != null) payload['errorCode'] = errorCode;

    final envelope = <String, dynamic>{
      'type': 'EXECUTION_REPORT',
      'payload': payload,
    };
    if (correlationId != null) envelope['correlationId'] = correlationId;
    _send(envelope);
  }

  void _send(Map<String, dynamic> envelope) {
    try {
      _channel?.sink.add(jsonEncode(envelope));
    } catch (_) {
      // Socket may be closed; reconnect triggered by onDone/onError
    }
  }

  void _scheduleReconnect({int delaySeconds = 0}) {
    if (_disposed) return;
    final delay = delaySeconds > 0 ? delaySeconds : _reconnectDelaySec;
    _reconnectDelaySec = (_reconnectDelaySec * 2).clamp(2, 60);
    Future.delayed(Duration(seconds: delay), () {
      if (!_disposed) {
        _reconnectDelaySec = 2;
        connect();
      }
    });
  }

  void _log(String msg) {
    // ignore: avoid_print
    print('[AutomationDispatchClient] $msg');
  }
}

// Internal result type ---------------------------------------------------------

class _ActionResult {
  const _ActionResult._({
    required this.success,
    this.output,
    this.failureReason,
    this.errorCode,
  });

  factory _ActionResult.success(Map<String, dynamic> output) =>
      _ActionResult._(success: true, output: output);

  factory _ActionResult.failure(String reason, String code) =>
      _ActionResult._(success: false, failureReason: reason, errorCode: code);

  final bool success;
  final Map<String, dynamic>? output;
  final String? failureReason;
  final String? errorCode;
}
