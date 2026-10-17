import 'package:flutter/material.dart';
import 'package:flutter_tts/flutter_tts.dart';

import 'automation_dispatch_client.dart';
import 'jarvis_api_client.dart';

void main() => runApp(const AstraDesktopApp());

class AstraDesktopApp extends StatelessWidget {
  const AstraDesktopApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ThemeData.dark(useMaterial3: true),
        home: const JarvisDesktopHome(),
      );
}

class JarvisDesktopHome extends StatefulWidget {
  const JarvisDesktopHome({super.key});

  @override
  State<JarvisDesktopHome> createState() => _JarvisDesktopHomeState();
}

class _JarvisDesktopHomeState extends State<JarvisDesktopHome> {
  final _input = TextEditingController();
  final _client = JarvisDesktopClient();
  final _tts = FlutterTts();
  String? _conversationUeid;
  String _status = 'Ready. Connect the shared ASTRA backend to begin.';
  bool _sending = false;

  // ─── Automation dispatch client ────────────────────────────────────────
  late final AutomationDispatchClient _automationClient;

  @override
  void initState() {
    super.initState();
    // Read identity from environment variables set at launch time.
    // Example: flutter run --dart-define=ASTRA_ACTOR_UEID=USR-xxx --dart-define=ASTRA_DEVICE_UEID=DEV-yyy
    const actorUeid = String.fromEnvironment('ASTRA_ACTOR_UEID', defaultValue: 'USR-local');
    const deviceUeid = String.fromEnvironment('ASTRA_DEVICE_UEID', defaultValue: 'DEV-local');
    _automationClient = AutomationDispatchClient(
      actorUeid: actorUeid,
      deviceUeid: deviceUeid,
    );
    _automationClient.connect();
  }

  @override
  void dispose() {
    _automationClient.dispose();
    _input.dispose();
    _tts.stop();
    super.dispose();
  }

  Future<void> _send() async {
    final message = _input.text.trim();
    if (message.isEmpty || _sending) return;
    setState(() {
      _sending = true;
      _status = 'Sending to ASTRA…';
    });
    try {
      final turn = await _client.submit(message, conversationUeid: _conversationUeid);
      _conversationUeid = turn.conversationUeid;
      final reply = turn.assistantReply;
      if (reply == null || reply.isEmpty) {
        setState(() => _status = 'The turn was saved, but no response provider is configured.');
      } else {
        setState(() => _status = reply);
        await _tts.setLanguage('en-IN');
        await _tts.speak(reply);
      }
      _input.clear();
    } catch (_) {
      setState(() => _status = 'Could not reach ASTRA. Verify the backend address and status.');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('ASTRA JARVIS · Windows foundation')),
        body: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Shared ASTRA brain', style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              Text(_status),
              const Spacer(),
              TextField(
                controller: _input,
                onSubmitted: (_) => _send(),
                decoration: const InputDecoration(labelText: 'Talk to JARVIS', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: _sending ? null : _send,
                icon: const Icon(Icons.send),
                label: Text(_sending ? 'Sending…' : 'Send'),
              ),
            ],
          ),
        ),
      );
}
