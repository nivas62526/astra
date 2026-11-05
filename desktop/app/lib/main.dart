import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';

import 'automation_dispatch_client.dart';
import 'astra_runtime_config.dart';
import 'jarvis_api_client.dart';

void main() => runApp(const AstraDesktopApp());

class AstraDesktopApp extends StatelessWidget {
  final bool autoConnect;
  const AstraDesktopApp({super.key, this.autoConnect = true});

  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    theme: ThemeData.dark(useMaterial3: true).copyWith(
      colorScheme: const ColorScheme.dark(
        primary: Color(0xFF54C8FF),
        surface: Color(0xFF101722),
      ),
      scaffoldBackgroundColor: const Color(0xFF070B12),
    ),
    home: JarvisDesktopHome(autoConnect: autoConnect),
  );
}

// ─── Voice states ─────────────────────────────────────────────────────────────
enum DesktopVoiceState {
  idle,
  listening,
  sending,
  speaking,
  unavailable,
  error,
}

class JarvisDesktopHome extends StatefulWidget {
  final bool autoConnect;
  const JarvisDesktopHome({super.key, this.autoConnect = true});

  @override
  State<JarvisDesktopHome> createState() => _JarvisDesktopHomeState();
}

class _JarvisDesktopHomeState extends State<JarvisDesktopHome> {
  // ─── Colours ────────────────────────────────────────────────────────────
  static const _bg = Color(0xFF070B12);
  static const _panel = Color(0xFF101722);
  static const _cyan = Color(0xFF54C8FF);
  static const _muted = Color(0xFF8C9BAD);
  static const _line = Color(0xFF202D3D);

  // ─── Controllers / clients ───────────────────────────────────────────────
  final _input = TextEditingController();
  final _scrollCtrl = ScrollController();
  final _jarvisClient = JarvisDesktopClient();
  final _tts = FlutterTts();
  final _stt = SpeechToText();
  Process? _fishAudioPlayerProcess;

  String? _conversationUeid;
  bool _sending = false;
  bool _sttReady = false;
  bool _turnInFlight = false;

  DesktopVoiceState _voiceState = DesktopVoiceState.idle;
  String _transcript = '';
  String _statusMessage = 'Ready. Connect the shared ASTRA backend to begin.';

  // ─── Chat history ────────────────────────────────────────────────────────
  final List<_ChatMessage> _messages = [];

  // ─── Automation dispatch client ──────────────────────────────────────────
  late final AutomationDispatchClient _automationClient;
  AutomationConnectionStatus _wsStatus =
      AutomationConnectionStatus.disconnected;

  bool _disposed = false;

  // ─── Lifecycle ────────────────────────────────────────────────────────────
  @override
  void initState() {
    super.initState();
    _automationClient = AutomationDispatchClient(
      actorUeid: AstraRuntimeConfig.identityUeid,
      deviceUeid: AstraRuntimeConfig.deviceUeid,
      onStatusChanged: (status, detail) {
        if (!_disposed && mounted) setState(() => _wsStatus = status);
      },
    );
    if (widget.autoConnect) _automationClient.connect();
    _initStt();
  }

  @override
  void dispose() {
    _disposed = true;
    _automationClient.dispose();
    _input.dispose();
    _scrollCtrl.dispose();
    _stt.stop();
    _tts.stop();
    super.dispose();
  }

  // ─── STT initialisation ──────────────────────────────────────────────────
  Future<void> _initStt() async {
    final available = await _stt.initialize(
      onStatus: (status) {
        if (status == 'done' && _voiceState == DesktopVoiceState.listening) {
          _finishListening();
        }
      },
      onError: (error) {
        if (mounted) {
          setState(() {
            _voiceState = DesktopVoiceState.error;
            _statusMessage = 'Voice recognition error: ${error.errorMsg}';
          });
        }
      },
    );
    if (mounted) setState(() => _sttReady = available);
  }

  // ─── Voice start / stop ──────────────────────────────────────────────────
  Future<void> _toggleVoice() async {
    if (_voiceState == DesktopVoiceState.listening) {
      await _stt.stop();
      await _finishListening();
      return;
    }
    if (_turnInFlight) return;
    if (!_sttReady) {
      setState(() {
        _voiceState = DesktopVoiceState.unavailable;
        _statusMessage = 'Speech recognition is not available on this device.';
      });
      return;
    }
    await _tts.stop();
    setState(() {
      _transcript = '';
      _voiceState = DesktopVoiceState.listening;
      _statusMessage = 'Listening… press the mic again when done.';
    });
    await _stt.listen(onResult: _handleSpeechResult);
  }

  void _handleSpeechResult(SpeechRecognitionResult result) {
    setState(() => _transcript = result.recognizedWords);
  }

  Future<void> _finishListening() async {
    if (_turnInFlight || _voiceState != DesktopVoiceState.listening) return;
    final text = _transcript.trim();
    if (text.isEmpty) {
      setState(() {
        _voiceState = DesktopVoiceState.idle;
        _statusMessage = 'No speech was recognised. Please try again.';
        _transcript = '';
      });
      return;
    }
    _input.text = text;
    _transcript = '';
    await _send();
  }

  // ─── Text / voice send ───────────────────────────────────────────────────
  Future<void> _send() async {
    final message = _input.text.trim();
    if (message.isEmpty || _sending || _turnInFlight) return;

    _turnInFlight = true;
    setState(() {
      _sending = true;
      _voiceState = DesktopVoiceState.sending;
      _statusMessage = 'Sending to ASTRA…';
    });

    _addMessage(_ChatMessage(role: 'user', content: message));
    _input.clear();

    try {
      final turn = await _jarvisClient.submit(
        message,
        conversationUeid: _conversationUeid,
      );
      _conversationUeid = turn.conversationUeid;
      final reply = turn.assistantReply;
      if (reply == null || reply.isEmpty) {
        setState(() {
          _voiceState = DesktopVoiceState.idle;
          _statusMessage =
              'The turn was saved, but no response provider is configured.';
        });
        _addMessage(
          _ChatMessage(
            role: 'error',
            content: 'No response provider is configured. Configure AI_PROVIDER in the backend.',
          ),
        );
      } else {
        setState(() {
          _voiceState = DesktopVoiceState.speaking;
          _statusMessage = reply;
        });
        _addMessage(_ChatMessage(role: 'assistant', content: reply));
        // Try Fish Audio TTS from backend, fall back to platform TTS.
        await _speakWithFallback(reply);
        setState(() {
          _voiceState = DesktopVoiceState.idle;
          _statusMessage = 'Ready for your next command.';
        });
      }
    } catch (e) {
      setState(() {
        _voiceState = DesktopVoiceState.error;
        _statusMessage =
            'Could not reach ASTRA. Verify the backend address and status.';
      });
      _addMessage(
        _ChatMessage(
          role: 'error',
          content: 'Could not reach the ASTRA backend. Check your connection and try again.',
        ),
      );
    } finally {
      _turnInFlight = false;
      if (mounted) setState(() => _sending = false);
    }
  }

  void _addMessage(_ChatMessage msg) {
    setState(() => _messages.add(msg));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  // ─── Fish Audio TTS with platform fallback ──────────────────────────────
  Future<void> _speakWithFallback(String text) async {
    // Try Fish Audio TTS from the backend first.
    final audioBytes = await _jarvisClient.fetchSpeechAudio(text);
    if (audioBytes != null && audioBytes.isNotEmpty) {
      File? tempFile;
      try {
        final tempDir = Directory.systemTemp;
        tempFile = File(
          '${tempDir.path}${Platform.pathSeparator}astra_tts_${DateTime.now().millisecondsSinceEpoch}.mp3',
        );
        await tempFile.writeAsBytes(audioBytes);
        if (await _playFishAudio(tempFile)) {
          return;
        }
      } catch (error) {
        debugPrint('Fish Audio playback setup failed: $error');
      } finally {
        if (tempFile != null && await tempFile.exists()) {
          await tempFile.delete();
        }
      }
    }
    // Fall back only when Fish Audio did not return or could not play audio.
    await _tts.setLanguage('en-IN');
    await _tts.setSpeechRate(0.46);
    await _tts.awaitSpeakCompletion(true);
    await _tts.speak(text);
  }

  Future<bool> _playFishAudio(File audioFile) async {
    if (!Platform.isWindows) return false;

    // WPF's MediaPlayer opens media asynchronously. Reading NaturalDuration
    // immediately (the old implementation) can be zero or unknown, which
    // closes the player before a frame reaches the audio device. Keep a STA
    // dispatcher running until MediaEnded, MediaFailed, or a bounded timeout.
    final fileUri = Uri.file(audioFile.absolute.path)
        .toString()
        .replaceAll("'", "''");
    final command = r'''
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore
$script:astraPlaybackState = 'opening'
$script:astraPlaybackFailure = ''
$player = [System.Windows.Media.MediaPlayer]::new()
$watchdog = [System.Windows.Threading.DispatcherTimer]::new()
$watchdog.Interval = [TimeSpan]::FromSeconds(120)
$finish = {
  param([string]$state)
  $script:astraPlaybackState = $state
  [System.Windows.Threading.Dispatcher]::CurrentDispatcher.BeginInvokeShutdown(
    [System.Windows.Threading.DispatcherPriority]::Background
  )
}
$player.add_MediaOpened({
  $script:astraPlaybackState = 'playing'
  $player.Play()
})
$player.add_MediaEnded({ & $finish 'ended' })
$player.add_MediaFailed({
  param($sender, $event)
  $script:astraPlaybackFailure = $event.ErrorException.Message
  & $finish 'failed'
})
$watchdog.add_Tick({ & $finish 'timed-out' })
$watchdog.Start()
$player.Open([Uri]::new('__ASTRA_FILE_URI__'))
[System.Windows.Threading.Dispatcher]::Run()
$watchdog.Stop()
$player.Close()
if ($script:astraPlaybackState -ne 'ended') {
  Write-Error ("Fish Audio playback ended as " + $script:astraPlaybackState + ': ' + $script:astraPlaybackFailure)
  exit 1
}
'''.replaceAll('__ASTRA_FILE_URI__', fileUri);

    final process = await Process.start('powershell.exe', [
      '-Sta',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      command,
    ]);
    _fishAudioPlayerProcess = process;
    try {
      final output = await Future.wait([
        process.stdout.transform(utf8.decoder).join(),
        process.stderr.transform(utf8.decoder).join(),
      ]);
      final exitCode = await process.exitCode;
      if (exitCode == 0) return true;
      debugPrint(
        'Fish Audio player exited with $exitCode: '
        '${output.where((stream) => stream.trim().isNotEmpty).join(' ')}',
      );
      return false;
    } finally {
      if (identical(_fishAudioPlayerProcess, process)) {
        _fishAudioPlayerProcess = null;
      }
    }
  }

  void _stopSpeaking() {
    _fishAudioPlayerProcess?.kill();
    _tts.stop();
    setState(() {
      _voiceState = DesktopVoiceState.idle;
      _statusMessage = 'Speech stopped.';
    });
  }

  // ─── Build ───────────────────────────────────────────────────────────────
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _bg,
      appBar: _buildAppBar(),
      body: Column(
        children: [
          _buildStatusBar(),
          Expanded(child: _buildChatArea()),
          _buildLiveTranscript(),
          _buildComposer(),
        ],
      ),
    );
  }

  PreferredSizeWidget _buildAppBar() {
    return AppBar(
      backgroundColor: _panel,
      elevation: 0,
      title: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: _cyan.withValues(alpha: .1),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: _cyan.withValues(alpha: .4)),
            ),
            child: const Icon(Icons.blur_on_rounded, color: _cyan, size: 20),
          ),
          const SizedBox(width: 10),
          const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'ASTRA',
                style: TextStyle(
                  fontSize: 16,
                  letterSpacing: 3,
                  fontWeight: FontWeight.w800,
                ),
              ),
              Text(
                'WINDOWS ASSISTANT',
                style: TextStyle(
                  fontSize: 8,
                  letterSpacing: 1.5,
                  color: _muted,
                ),
              ),
            ],
          ),
        ],
      ),
      actions: [
        if (_voiceState == DesktopVoiceState.speaking)
          IconButton(
            icon: const Icon(Icons.volume_off, color: Colors.orangeAccent),
            tooltip: 'Stop speaking',
            onPressed: _stopSpeaking,
          ),
        const SizedBox(width: 8),
      ],
    );
  }

  Widget _buildStatusBar() {
    final (label, color) = _wsStatusLabel();
    final voiceLabel = _voiceMicLabel();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        color: _panel.withValues(alpha: .6),
        border: const Border(bottom: BorderSide(color: _line)),
      ),
      child: Row(
        children: [
          Icon(Icons.circle, size: 7, color: color),
          const SizedBox(width: 6),
          Text(label, style: const TextStyle(fontSize: 10, color: _muted)),
          const Spacer(),
          Icon(
            _voiceState == DesktopVoiceState.listening
                ? Icons.graphic_eq
                : Icons.mic_none,
            size: 14,
            color: _voiceState == DesktopVoiceState.listening ? _cyan : _muted,
          ),
          const SizedBox(width: 4),
          Text(voiceLabel, style: const TextStyle(fontSize: 10, color: _muted)),
        ],
      ),
    );
  }

  (String, Color) _wsStatusLabel() {
    return switch (_wsStatus) {
      AutomationConnectionStatus.registered => ('AGENT CONNECTED', _cyan),
      AutomationConnectionStatus.registering => ('REGISTERING…', Colors.amber),
      AutomationConnectionStatus.connecting => ('CONNECTING…', Colors.amber),
      AutomationConnectionStatus.reconnecting => (
        'RECONNECTING…',
        Colors.amber,
      ),
      AutomationConnectionStatus.error => ('AGENT ERROR', Colors.redAccent),
      AutomationConnectionStatus.disposed => ('DISPOSED', _muted),
      AutomationConnectionStatus.disconnected => ('AGENT DISCONNECTED', _muted),
    };
  }

  String _voiceMicLabel() {
    return switch (_voiceState) {
      DesktopVoiceState.listening => 'LISTENING',
      DesktopVoiceState.sending => 'SENDING',
      DesktopVoiceState.speaking => 'SPEAKING',
      DesktopVoiceState.unavailable => 'UNAVAILABLE',
      DesktopVoiceState.error => 'ERROR',
      DesktopVoiceState.idle => _sttReady ? 'READY' : 'VOICE OFF',
    };
  }

  Widget _buildChatArea() {
    if (_messages.isEmpty) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(
                color: _cyan.withValues(alpha: .08),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: _cyan.withValues(alpha: .3)),
              ),
              child: const Icon(Icons.blur_on_rounded, color: _cyan, size: 38),
            ),
            const SizedBox(height: 16),
            const Text(
              'ASTRA CORE',
              style: TextStyle(letterSpacing: 3, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(
              _statusMessage.toUpperCase(),
              style: const TextStyle(
                color: _cyan,
                fontSize: 9,
                letterSpacing: 1.5,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      );
    }

    return ListView.builder(
      controller: _scrollCtrl,
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
      itemCount: _messages.length + (_sending ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == _messages.length) {
          return const _TypingIndicator();
        }
        return _ChatBubble(message: _messages[index]);
      },
    );
  }

  Widget _buildLiveTranscript() {
    if (_voiceState != DesktopVoiceState.listening || _transcript.isEmpty) {
      return const SizedBox.shrink();
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      color: _cyan.withValues(alpha: .07),
      child: Row(
        children: [
          const Icon(Icons.mic, size: 14, color: _cyan),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              _transcript,
              style: const TextStyle(
                color: _cyan,
                fontSize: 12,
                fontStyle: FontStyle.italic,
              ),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildComposer() {
    final listening = _voiceState == DesktopVoiceState.listening;
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 14),
      decoration: const BoxDecoration(
        color: _panel,
        border: Border(top: BorderSide(color: _line)),
      ),
      child: Row(
        children: [
          // Voice button
          _MicButton(
            state: _voiceState,
            sttReady: _sttReady,
            onTap: _toggleVoice,
          ),
          const SizedBox(width: 10),
          // Text field
          Expanded(
            child: TextField(
              controller: _input,
              onSubmitted: (_) => _send(),
              enabled: !_sending,
              style: const TextStyle(fontSize: 13),
              decoration: InputDecoration(
                hintText: listening
                    ? 'Listening… or type a command'
                    : 'Talk to ASTRA',
                hintStyle: const TextStyle(color: _muted, fontSize: 13),
                filled: true,
                fillColor: _bg,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: const BorderSide(color: _line),
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(
                    color: listening ? _cyan.withValues(alpha: .5) : _line,
                  ),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: const BorderSide(color: _cyan),
                ),
                contentPadding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
              ),
            ),
          ),
          const SizedBox(width: 10),
          // Send button
          FilledButton.icon(
            onPressed: _sending ? null : _send,
            style: FilledButton.styleFrom(
              backgroundColor: _cyan,
              foregroundColor: Colors.black,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            icon: _sending
                ? const SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.black,
                    ),
                  )
                : const Icon(Icons.send, size: 16),
            label: Text(_sending ? 'Sending…' : 'Send'),
          ),
        ],
      ),
    );
  }
}

// ─── Mic Button ────────────────────────────────────────────────────────────────
class _MicButton extends StatelessWidget {
  const _MicButton({
    required this.state,
    required this.sttReady,
    required this.onTap,
  });

  final DesktopVoiceState state;
  final bool sttReady;
  final VoidCallback onTap;

  static const _cyan = Color(0xFF54C8FF);

  @override
  Widget build(BuildContext context) {
    final listening = state == DesktopVoiceState.listening;
    final unavailable = state == DesktopVoiceState.unavailable || !sttReady;

    return Tooltip(
      message: unavailable
          ? 'Voice recognition not available'
          : listening
          ? 'Stop listening and send'
          : 'Start voice input',
      child: InkWell(
        onTap: unavailable ? null : onTap,
        borderRadius: BorderRadius.circular(12),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          width: 44,
          height: 44,
          decoration: BoxDecoration(
            color: listening
                ? _cyan.withValues(alpha: .18)
                : unavailable
                ? Colors.white.withValues(alpha: .04)
                : _cyan.withValues(alpha: .08),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: listening
                  ? _cyan.withValues(alpha: .6)
                  : unavailable
                  ? Colors.white.withValues(alpha: .08)
                  : _cyan.withValues(alpha: .25),
            ),
          ),
          child: Icon(
            listening ? Icons.graphic_eq : Icons.mic_none_rounded,
            color: unavailable ? Colors.white24 : _cyan,
            size: 22,
          ),
        ),
      ),
    );
  }
}

// ─── Chat bubble ───────────────────────────────────────────────────────────────
class _ChatBubble extends StatelessWidget {
  const _ChatBubble({required this.message});

  final _ChatMessage message;

  static const _panel = Color(0xFF101722);
  static const _cyan = Color(0xFF54C8FF);
  static const _line = Color(0xFF202D3D);

  @override
  Widget build(BuildContext context) {
    final isUser = message.role == 'user';
    final isError = message.role == 'error';

    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(
        mainAxisAlignment: isUser
            ? MainAxisAlignment.end
            : MainAxisAlignment.start,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!isUser) ...[
            CircleAvatar(
              radius: 14,
              backgroundColor: isError
                  ? Colors.redAccent.withValues(alpha: .15)
                  : _cyan.withValues(alpha: .12),
              child: Icon(
                isError ? Icons.error_outline : Icons.blur_on_rounded,
                size: 16,
                color: isError ? Colors.redAccent : _cyan,
              ),
            ),
            const SizedBox(width: 10),
          ],
          Flexible(
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: isUser
                    ? _cyan.withValues(alpha: .14)
                    : isError
                    ? Colors.redAccent.withValues(alpha: .08)
                    : _panel,
                borderRadius: BorderRadius.only(
                  topLeft: const Radius.circular(14),
                  topRight: const Radius.circular(14),
                  bottomLeft: Radius.circular(isUser ? 14 : 4),
                  bottomRight: Radius.circular(isUser ? 4 : 14),
                ),
                border: Border.all(
                  color: isUser
                      ? _cyan.withValues(alpha: .3)
                      : isError
                      ? Colors.redAccent.withValues(alpha: .2)
                      : _line,
                ),
              ),
              child: Text(
                message.content,
                style: TextStyle(
                  fontSize: 13,
                  height: 1.55,
                  color: isError ? Colors.redAccent.shade100 : Colors.white,
                ),
              ),
            ),
          ),
          if (isUser) ...[
            const SizedBox(width: 10),
            CircleAvatar(
              radius: 14,
              backgroundColor: _cyan.withValues(alpha: .16),
              child: const Icon(Icons.person_outline, size: 16, color: _cyan),
            ),
          ],
        ],
      ),
    );
  }
}

// ─── Typing indicator ─────────────────────────────────────────────────────────
class _TypingIndicator extends StatelessWidget {
  const _TypingIndicator();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(
        children: [
          CircleAvatar(
            radius: 14,
            backgroundColor: const Color(0xFF54C8FF).withValues(alpha: .12),
            child: const Icon(
              Icons.blur_on_rounded,
              size: 16,
              color: Color(0xFF54C8FF),
            ),
          ),
          const SizedBox(width: 10),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              color: const Color(0xFF101722),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFF202D3D)),
            ),
            child: const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _Dot(delay: 0),
                SizedBox(width: 5),
                _Dot(delay: 200),
                SizedBox(width: 5),
                _Dot(delay: 400),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Dot extends StatefulWidget {
  final int delay;
  const _Dot({required this.delay});

  @override
  State<_Dot> createState() => _DotState();
}

class _DotState extends State<_Dot> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  late final Animation<double> _anim;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 600),
    );
    _anim = Tween<double>(
      begin: 0,
      end: 1,
    ).animate(CurvedAnimation(parent: _ctrl, curve: Curves.easeInOut));
    Future.delayed(Duration(milliseconds: widget.delay), () {
      if (mounted) _ctrl.repeat(reverse: true);
    });
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _anim,
      builder: (_, child) => Opacity(
        opacity: 0.3 + _anim.value * 0.7,
        child: Transform.translate(
          offset: Offset(0, -4 * _anim.value),
          child: const SizedBox(
            width: 7,
            height: 7,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: Color(0xFF54C8FF),
                shape: BoxShape.circle,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ─── Data ─────────────────────────────────────────────────────────────────────
class _ChatMessage {
  const _ChatMessage({required this.role, required this.content});
  final String role;
  final String content;
}
