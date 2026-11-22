import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:web_socket_channel/web_socket_channel.dart';

enum AutomationConnectionStatus {
  disconnected,
  connecting,
  registering,
  registered,
  reconnecting,
  error,
  disposed,
}

typedef AutomationConnectionStatusListener = void Function(
  AutomationConnectionStatus status,
  String? detail,
);

/// ASTRA's guarded desktop automation WebSocket client.
class AutomationDispatchClient {
  AutomationDispatchClient({
    required this.actorUeid,
    required this.deviceUeid,
    String? wsBaseUrl,
    this.onStatusChanged,
  }) : _wsBaseUrl =
           (wsBaseUrl ??
                   const String.fromEnvironment(
                     'ASTRA_WS_BASE_URL',
                     defaultValue: 'ws://localhost:3000',
                   ))
               .replaceFirst(RegExp(r'/+$'), '');

  final String actorUeid;
  final String deviceUeid;
  final String _wsBaseUrl;
  final AutomationConnectionStatusListener? onStatusChanged;

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _subscription;
  Timer? _reconnectTimer;
  bool _registered = false;
  bool _connecting = false;
  bool _disposed = false;
  int _reconnectDelaySeconds = 2;
  int _connectionGeneration = 0;
  AutomationConnectionStatus _status = AutomationConnectionStatus.disconnected;

  static const List<String> allowedActions = [
    'LOCK_SCREEN',
    'TAKE_SCREENSHOT',
    'CREATE_REMINDER',
    'OPEN_APPLICATION',
  ];

  AutomationConnectionStatus get status => _status;
  bool get isRegistered => _registered;

  Future<void> connect() async {
    if (_disposed || _connecting || _registered) return;

    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    final generation = ++_connectionGeneration;
    _clearConnection();
    _connecting = true;
    _setStatus(AutomationConnectionStatus.connecting);

    try {
      final channel = WebSocketChannel.connect(
        Uri.parse('$_wsBaseUrl/ws/automation'),
      );
      _channel = channel;
      _subscription = channel.stream.listen(
        (raw) => _onMessage(raw, generation),
        onDone: () => _onDisconnect(generation),
        onError: (Object error) => _onError(generation, error),
        cancelOnError: false,
      );

      // A channel is not writable until the WebSocket handshake completes.
      await channel.ready.timeout(const Duration(seconds: 15));
      if (_disposed ||
          generation != _connectionGeneration ||
          !identical(channel, _channel)) {
        return;
      }

      _connecting = false;
      _setStatus(AutomationConnectionStatus.registering);
      if (!_sendRegister()) _scheduleReconnect();
    } catch (error) {
      if (_disposed || generation != _connectionGeneration) return;
      _registered = false;
      _connecting = false;
      _clearConnection();
      _setStatus(AutomationConnectionStatus.error, 'Connection failed: $error');
      _scheduleReconnect();
    }
  }

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _registered = false;
    _connecting = false;
    _connectionGeneration++;
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _clearConnection();
    _setStatus(AutomationConnectionStatus.disposed);
  }

  void _onMessage(dynamic raw, int generation) {
    if (_disposed || generation != _connectionGeneration) return;
    try {
      if (raw is! String) {
        return _protocolError('Received a non-text WebSocket message.');
      }
      final decoded = jsonDecode(raw);
      if (decoded is! Map) {
        return _protocolError('Received a JSON value that is not an envelope.');
      }
      final envelope = Map<String, dynamic>.from(decoded);
      final type = envelope['type'];
      if (type is! String) {
        return _protocolError('Received an envelope without a string type.');
      }
      final rawPayload = envelope['payload'];
      final payload = rawPayload is Map
          ? Map<String, dynamic>.from(rawPayload)
          : null;
      final rawCorrelationId = envelope['correlationId'];
      final correlationId = rawCorrelationId is String
          ? rawCorrelationId
          : null;

      switch (type) {
        case 'DISPATCH_ACK':
          _handleAck(payload);
          break;
        case 'DISPATCH':
          _handleDispatch(payload, correlationId);
          break;
        case 'ERROR':
          final code = (payload?['code'] ?? 'UNKNOWN').toString();
          final message = (payload?['message'] ?? '').toString();
          _setStatus(AutomationConnectionStatus.error, '$code: $message');
          if (!_registered) {
            _clearConnection();
            _scheduleReconnect(delaySeconds: 30);
          }
          break;
        default:
          _protocolError('Received unknown message type "$type".');
      }
    } catch (error) {
      _protocolError('Could not parse WebSocket message: $error');
    }
  }

  void _handleAck(Map<String, dynamic>? payload) {
    final acknowledgement = payload?['status'];
    if (acknowledgement == 'REGISTERED' &&
        payload?['deviceUeid'] == deviceUeid) {
      _registered = true;
      _reconnectDelaySeconds = 2;
      _setStatus(AutomationConnectionStatus.registered);
      return;
    }
    if (acknowledgement == 'REPORT_ACCEPTED' ||
        acknowledgement == 'DISPATCHED') {
      return;
    }
    _protocolError('Received an invalid acknowledgement envelope.');
  }

  void _onDisconnect(int generation) {
    if (_disposed || generation != _connectionGeneration) return;
    _registered = false;
    _connecting = false;
    _clearConnection();
    _setStatus(
      AutomationConnectionStatus.disconnected,
      'WebSocket disconnected.',
    );
    _scheduleReconnect();
  }

  void _onError(int generation, Object error) {
    if (_disposed || generation != _connectionGeneration) return;
    _registered = false;
    _connecting = false;
    _clearConnection();
    _setStatus(AutomationConnectionStatus.error, 'WebSocket error: $error');
    _scheduleReconnect();
  }

  void _handleDispatch(Map<String, dynamic>? payload, String? correlationId) {
    final taskUeid = _nonEmptyString(payload?['taskUeid']);
    final executionUeid = _nonEmptyString(payload?['executionUeid']);
    if (!_registered) {
      return _rejectDispatchIfPossible(
        taskUeid: taskUeid,
        executionUeid: executionUeid,
        correlationId: correlationId,
        reason: 'Desktop registration is not complete.',
        errorCode: 'NOT_REGISTERED',
      );
    }

    final actionType = _nonEmptyString(payload?['actionType']);
    if (taskUeid == null || executionUeid == null || actionType == null) {
      return _rejectDispatchIfPossible(
        taskUeid: taskUeid,
        executionUeid: executionUeid,
        correlationId: correlationId,
        reason: 'DISPATCH is missing required fields.',
        errorCode: 'INVALID_DISPATCH',
      );
    }
    final rawParameters = payload?['parameters'];
    if (rawParameters != null && rawParameters is! Map) {
      return _rejectDispatchIfPossible(
        taskUeid: taskUeid,
        executionUeid: executionUeid,
        correlationId: correlationId,
        reason: 'DISPATCH parameters must be an object.',
        errorCode: 'INVALID_DISPATCH',
      );
    }
    final deadline = payload?['deadline'] is String
        ? DateTime.tryParse(payload!['deadline'] as String)
        : null;
    if (deadline == null ||
        !DateTime.now().toUtc().isBefore(deadline.toUtc())) {
      return _rejectDispatchIfPossible(
        taskUeid: taskUeid,
        executionUeid: executionUeid,
        correlationId: correlationId,
        reason: deadline == null
            ? 'DISPATCH contains an invalid deadline.'
            : 'DISPATCH deadline has already elapsed.',
        errorCode: deadline == null ? 'INVALID_DISPATCH' : 'DISPATCH_EXPIRED',
      );
    }
    if (!allowedActions.contains(actionType)) {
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

    final parameters = rawParameters == null
        ? <String, dynamic>{}
        : Map<String, dynamic>.from(rawParameters as Map);
    _executeAction(actionType, parameters)
        .then((result) {
          _sendReport(
            taskUeid: taskUeid,
            executionUeid: executionUeid,
            success: result.success,
            output: result.output,
            failureReason: result.failureReason,
            errorCode: result.errorCode,
            correlationId: correlationId,
          );
        })
        .catchError((Object error) {
          _sendReport(
            taskUeid: taskUeid,
            executionUeid: executionUeid,
            success: false,
            failureReason: 'Unexpected error: $error',
            errorCode: 'EXECUTION_EXCEPTION',
            correlationId: correlationId,
          );
        });
  }

  void _rejectDispatchIfPossible({
    required String? taskUeid,
    required String? executionUeid,
    required String? correlationId,
    required String reason,
    required String errorCode,
  }) {
    _protocolError(reason);
    if (taskUeid == null || executionUeid == null) return;
    _sendReport(
      taskUeid: taskUeid,
      executionUeid: executionUeid,
      success: false,
      failureReason: reason,
      errorCode: errorCode,
      correlationId: correlationId,
    );
  }

  Future<_ActionResult> _executeAction(
    String actionType,
    Map<String, dynamic> parameters,
  ) async {
    switch (actionType) {
      case 'LOCK_SCREEN':
        return _lockScreen();
      case 'TAKE_SCREENSHOT':
        return _takeScreenshot();
      case 'CREATE_REMINDER':
        return _createReminder(parameters);
      case 'OPEN_APPLICATION':
        return _openApplication(parameters);
      default:
        return _ActionResult.failure(
          'No handler for action $actionType',
          'NO_HANDLER',
        );
    }
  }

  Future<_ActionResult> _lockScreen() async {
    if (!Platform.isWindows) {
      return _ActionResult.failure(
        'LOCK_SCREEN only supported on Windows.',
        'PLATFORM_NOT_SUPPORTED',
      );
    }
    try {
      final result = await Process.run('rundll32.exe', [
        'user32.dll,LockWorkStation',
      ]);
      if (result.exitCode != 0) {
        return _ActionResult.failure(
          'Lock command exited with code ${result.exitCode}.',
          'LOCK_FAILED',
        );
      }
      return _ActionResult.success({
        'action': 'LOCK_SCREEN',
        'timestamp': DateTime.now().toIso8601String(),
      });
    } catch (error) {
      return _ActionResult.failure('Lock failed: $error', 'LOCK_FAILED');
    }
  }

  Future<_ActionResult> _takeScreenshot() async {
    if (!Platform.isWindows) {
      return _ActionResult.failure(
        'TAKE_SCREENSHOT only supported on Windows.',
        'PLATFORM_NOT_SUPPORTED',
      );
    }
    final directory = Directory.systemTemp.path;
    final timestamp = DateTime.now().millisecondsSinceEpoch;
    final outputPath =
        '$directory${Platform.pathSeparator}astra_screenshot_$timestamp.png';
    try {
      final result = await Process.run('powershell', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        r'$ErrorActionPreference = "Stop"; '
            'Add-Type -AssemblyName System.Windows.Forms; '
            r'$s=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; '
            r'$bmp=New-Object System.Drawing.Bitmap($s.Width,$s.Height); '
            r'$g=[System.Drawing.Graphics]::FromImage($bmp); '
            r'$g.CopyFromScreen(0,0,0,0,$bmp.Size); '
            '\$bmp.Save("$outputPath"); '
            r'$g.Dispose(); $bmp.Dispose()',
      ]);
      if (result.exitCode != 0) {
        return _ActionResult.failure(
          'Screenshot command exited with code ${result.exitCode}.',
          'SCREENSHOT_FAILED',
        );
      }
      final file = File(outputPath);
      if (!await file.exists()) {
        return _ActionResult.failure(
          'Screenshot command did not create its output file.',
          'SCREENSHOT_OUTPUT_MISSING',
        );
      }
      if (await file.length() <= 0) {
        return _ActionResult.failure(
          'Screenshot output file is empty.',
          'SCREENSHOT_OUTPUT_EMPTY',
        );
      }
      await file.openRead(0, 1).first;
      return _ActionResult.success({
        'savedTo': outputPath,
        'timestamp': DateTime.now().toIso8601String(),
      });
    } catch (error) {
      return _ActionResult.failure(
        'Screenshot failed: $error',
        'SCREENSHOT_FAILED',
      );
    }
  }

  Future<_ActionResult> _createReminder(Map<String, dynamic> parameters) async {
    final message = parameters['message'] is String
        ? parameters['message'] as String
        : 'ASTRA reminder';
    final dueAt = parameters['dueAt'] is String
        ? parameters['dueAt'] as String
        : DateTime.now().add(const Duration(minutes: 5)).toIso8601String();
    final file = File(
      '${Directory.systemTemp.path}${Platform.pathSeparator}astra_reminder_${DateTime.now().millisecondsSinceEpoch}.txt',
    );
    final content = '[$dueAt] $message\n';
    try {
      await file.writeAsString(content);
      if (!await file.exists() || await file.readAsString() != content) {
        return _ActionResult.failure(
          'Reminder output could not be verified.',
          'REMINDER_WRITE_FAILED',
        );
      }
      return _ActionResult.success({
        'reminderFile': file.path,
        'message': message,
        'dueAt': dueAt,
      });
    } catch (error) {
      return _ActionResult.failure(
        'Reminder failed: $error',
        'REMINDER_WRITE_FAILED',
      );
    }
  }

  Future<_ActionResult> _openApplication(
    Map<String, dynamic> parameters,
  ) async {
    final requestedApp = parameters['app'] is String
        ? (parameters['app'] as String).trim().toLowerCase()
        : '';
    const executables = <String, String>{
      'notepad': 'notepad.exe',
      'calculator': 'calc.exe',
      'mspaint': 'mspaint.exe',
      'wordpad': 'write.exe',
    };
    if (!Platform.isWindows) {
      return _ActionResult.failure(
        'OPEN_APPLICATION only supported on Windows.',
        'PLATFORM_NOT_SUPPORTED',
      );
    }
    try {
      if (requestedApp == 'chrome') return _openChrome();
      if (requestedApp == 'whatsapp') return _openWhatsApp();
      final executable = executables[requestedApp];
      if (executable == null) {
        return _ActionResult.failure(
          '"$requestedApp" is not in the allowed application list.',
          'APP_NOT_ALLOWED',
        );
      }
      final process = await Process.start(executable, const []);
      return _ActionResult.success({
        'launched': requestedApp,
        'processId': process.pid,
        'timestamp': DateTime.now().toIso8601String(),
      });
    } catch (error) {
      return _ActionResult.failure(
        'Failed to launch application: $error',
        'LAUNCH_FAILED',
      );
    }
  }

  Future<_ActionResult> _openChrome() async {
    final candidates = <String>[
      if (Platform.environment['PROGRAMFILES'] != null)
        '${Platform.environment['PROGRAMFILES']}\\Google\\Chrome\\Application\\chrome.exe',
      if (Platform.environment['PROGRAMFILES(X86)'] != null)
        '${Platform.environment['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe',
      if (Platform.environment['LOCALAPPDATA'] != null)
        '${Platform.environment['LOCALAPPDATA']}\\Google\\Chrome\\Application\\chrome.exe',
    ];
    String? executable;
    for (final candidate in candidates) {
      if (File(candidate).existsSync()) {
        executable = candidate;
        break;
      }
    }
    if (executable == null) {
      return _ActionResult.failure(
        'Google Chrome is not installed in a supported Windows location.',
        'APP_NOT_INSTALLED',
      );
    }
    final process = await Process.start(executable, const []);
    return _ActionResult.success({
      'launched': 'chrome',
      'processId': process.pid,
      'timestamp': DateTime.now().toIso8601String(),
    });
  }

  Future<_ActionResult> _openWhatsApp() async {
    try {
      // Store-installed WhatsApp builds do not reliably expose a WhatsApp.exe
      // execution alias. Resolve the installed Start-menu registration instead.
      // The script has no user-controlled input and only accepts app IDs in the
      // Windows package form before asking Explorer to activate the app.
      final result = await Process.run('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        r'''$ErrorActionPreference = 'Stop'
$app = Get-StartApps |
  Where-Object {
    $_.Name -like 'WhatsApp*' -and
    $_.AppID -match '^[A-Za-z0-9._-]+![A-Za-z0-9._-]+$'
  } |
  Select-Object -First 1
if ($null -eq $app) {
  throw 'WhatsApp is not registered in the Windows Start menu.'
}
Start-Process "shell:AppsFolder/$($app.AppID)"
''',
      ]);
      if (result.exitCode != 0) {
        return _ActionResult.failure(
          'WhatsApp launch failed: ${result.stderr}'.trim(),
          'APP_LAUNCH_FAILED',
        );
      }
      return _ActionResult.success({
        'launched': 'whatsapp',
        'launchMethod': 'windows-start-menu-registration',
        'timestamp': DateTime.now().toIso8601String(),
      });
    } catch (error) {
      return _ActionResult.failure(
        'WhatsApp Desktop could not be launched: $error',
        'APP_LAUNCH_FAILED',
      );
    }
  }

  bool _sendRegister() => _send({
    'type': 'REGISTER',
    'correlationId': 'reg-${DateTime.now().millisecondsSinceEpoch}',
    'payload': {
      'actorUeid': actorUeid,
      'deviceUeid': deviceUeid,
      'supportedActions': allowedActions,
    },
  });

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

  bool _send(Map<String, dynamic> envelope) {
    final channel = _channel;
    if (_disposed || channel == null) {
      _setStatus(
        AutomationConnectionStatus.error,
        'Cannot send because the WebSocket is not connected.',
      );
      return false;
    }
    try {
      channel.sink.add(jsonEncode(envelope));
      return true;
    } catch (error) {
      _setStatus(
        AutomationConnectionStatus.error,
        'WebSocket send failed: $error',
      );
      _scheduleReconnect();
      return false;
    }
  }

  void _scheduleReconnect({int? delaySeconds}) {
    if (_disposed ||
        _registered ||
        _connecting ||
        _reconnectTimer?.isActive == true) {
      return;
    }
    final delay = delaySeconds ?? _reconnectDelaySeconds;
    _reconnectDelaySeconds = (_reconnectDelaySeconds * 2).clamp(2, 60).toInt();
    _setStatus(
      AutomationConnectionStatus.reconnecting,
      'Retrying in $delay seconds.',
    );
    _reconnectTimer = Timer(Duration(seconds: delay), () {
      _reconnectTimer = null;
      if (!_disposed) unawaited(connect());
    });
  }

  void _clearConnection() {
    final subscription = _subscription;
    final channel = _channel;
    _subscription = null;
    _channel = null;
    if (subscription != null) unawaited(subscription.cancel());
    if (channel != null) unawaited(channel.sink.close());
  }

  void _protocolError(String message) =>
      _setStatus(AutomationConnectionStatus.error, message);

  String? _nonEmptyString(Object? value) {
    if (value is! String) return null;
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  void _setStatus(AutomationConnectionStatus status, [String? detail]) {
    _status = status;
    onStatusChanged?.call(status, detail);
  }
}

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
