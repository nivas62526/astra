import 'package:flutter/material.dart';

import 'auth/astra_pairing_api_client.dart';
import 'auth/astra_session_store.dart';
import 'auth/pairing_dialog.dart';
import 'jarvis/jarvis_api_client.dart';
import 'jarvis/voice/jarvis_voice_controller.dart';

void main() => runApp(const AstraApp());

const bg = Color(0xFF070B12);
const panel = Color(0xFF101722);
const cyan = Color(0xFF54E9FF);
const muted = Color(0xFF8C9BAD);
const line = Color(0xFF202D3D);

class AstraApp extends StatelessWidget {
  const AstraApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ASTRA',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: bg,
        colorScheme: const ColorScheme.dark(
          primary: cyan,
          surface: panel,
        ),
        fontFamily: 'Roboto',
        useMaterial3: true,
      ),
      home: const AstraHome(),
    );
  }
}

class AstraHome extends StatefulWidget {
  const AstraHome({super.key});

  @override
  State<AstraHome> createState() => _AstraHomeState();
}

class _AstraHomeState extends State<AstraHome> {
  int selected = 0;
  late final JarvisVoiceController _voiceController;
  late final JarvisApiClient _apiClient;
  AstraHealth? _backendHealth;
  String? _backendError;
  bool _checkingBackend = false;

  static const pages = [
    'Intelligence',
    'Markets',
    'Memory',
    'Settings',
  ];

  @override
  void initState() {
    super.initState();
    _voiceController = JarvisVoiceController();
    _apiClient = JarvisApiClient();
    _checkBackendHealth();
  }

  @override
  void dispose() {
    _voiceController.dispose();
    _apiClient.dispose();
    super.dispose();
  }

  Future<void> _checkBackendHealth() async {
    if (_checkingBackend) return;
    setState(() {
      _checkingBackend = true;
      _backendError = null;
    });

    try {
      final health = await _apiClient.checkHealth();
      if (!mounted) return;
      setState(() => _backendHealth = health);
    } on JarvisApiException catch (error) {
      if (!mounted) return;
      setState(() => _backendError = error.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _backendError = 'Cannot reach the ASTRA backend.');
    } finally {
      if (mounted) {
        setState(() => _checkingBackend = false);
      }
    }
  }

  String get _backendStatus {
    if (_checkingBackend) return 'CHECKING';
    if (_backendHealth?.isReady == true) return 'READY';
    if (_backendHealth != null) return 'NOT READY';
    return 'OFFLINE';
  }

  Color get _backendStatusColor {
    if (_checkingBackend) return muted;
    if (_backendHealth?.isReady == true) return cyan;
    return Colors.redAccent;
  }

  Future<void> _toggleVoice() async {
    if (_voiceController.isListening) {
      await _voiceController.stopListening(onChanged: _refreshVoiceUi);
      return;
    }
    await _voiceController.startListening(onChanged: _refreshVoiceUi);
  }

  Future<void> _openPairingDialog() async {
    final result = await showDialog<AstraPairingResult>(
      context: context,
      builder: (_) => const PairingDialog(),
    );

    if (result == null || !mounted) return;

    setState(() {});
    _showMessage(
      'Paired ${result.session.deviceName}. '
      'Session expires ${result.session.expiresAt.toLocal()}.',
    );
  }

  void _refreshVoiceUi() {
    if (mounted) {
      setState(() {});
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            _topBar(),
            Expanded(
              child: IndexedStack(
                index: selected,
                children: [
                  _intelligencePage(),
                  _marketsPage(),
                  _memoryPage(),
                  _settingsPage(),
                ],
              ),
            ),
            _bottomNavigation(),
          ],
        ),
      ),
    );
  }

  Widget _topBar() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 15, 20, 12),
      child: Row(
        children: [
          Container(
            width: 43,
            height: 43,
            decoration: BoxDecoration(
              border: Border.all(color: cyan.withValues(alpha: .65)),
              borderRadius: BorderRadius.circular(14),
              color: cyan.withValues(alpha: .07),
            ),
            child: const Icon(Icons.blur_on_rounded, color: cyan, size: 29),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'ASTRA',
                  style: TextStyle(
                    fontSize: 21,
                    letterSpacing: 4,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                SizedBox(height: 2),
                Text(
                  'PERSONAL AI OPERATING SYSTEM',
                  style: TextStyle(
                    color: muted,
                    fontSize: 8,
                    letterSpacing: 1.1,
                  ),
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(
              border: Border.all(color: line),
              borderRadius: BorderRadius.circular(30),
            ),
            child: Row(
              children: [
                Icon(
                  Icons.circle,
                  size: 7,
                  color: _voiceController.state == JarvisVoiceState.error
                      ? Colors.redAccent
                      : cyan,
                ),
                const SizedBox(width: 6),
                Text(
                  _voiceController.state == JarvisVoiceState.error
                      ? 'VOICE ERROR'
                      : 'VOICE READY',
                  style: const TextStyle(fontSize: 9, color: muted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _intelligencePage() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        const Text(
          'YOUR INTELLIGENCE SPACE',
          style: TextStyle(
            color: cyan,
            fontSize: 10,
            letterSpacing: 2,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        const Text(
          'Think beyond.',
          style: TextStyle(fontSize: 30, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 5),
        const Text(
          'One assistant. Your connected world.',
          style: TextStyle(color: muted, fontSize: 13),
        ),
        const SizedBox(height: 8),
        const SizedBox(
          height: 235,
          child: Center(child: HolographicCore()),
        ),
        Center(
          child: Column(
            children: [
              const Text(
                'ASTRA CORE',
                style: TextStyle(
                  fontSize: 15,
                  letterSpacing: 4,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                _voiceController.statusMessage.toUpperCase(),
                style: const TextStyle(
                  color: cyan,
                  fontSize: 9,
                  letterSpacing: 1.7,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 24),
        GestureDetector(
          onTap: _toggleVoice,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 17, vertical: 16),
            decoration: BoxDecoration(
              color: panel,
              borderRadius: BorderRadius.circular(17),
              border: Border.all(
                color: _voiceController.isListening ? cyan : line,
              ),
            ),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: cyan.withValues(alpha: .10),
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Icon(
                    _voiceController.isListening
                        ? Icons.graphic_eq
                        : Icons.mic_none_rounded,
                    color: cyan,
                  ),
                ),
                const SizedBox(width: 13),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _voiceController.isListening
                            ? 'Stop and send command'
                            : 'Talk to ASTRA',
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 14,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        _voiceController.transcript.isEmpty
                            ? 'Push to talk · speech stays on device until sent'
                            : _voiceController.transcript,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: muted, fontSize: 11),
                      ),
                    ],
                  ),
                ),
                const Icon(Icons.arrow_forward_ios, size: 14, color: cyan),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        const _SectionTitle(title: 'YOUR WORKSPACES', trailing: '04 MODULES'),
        const SizedBox(height: 13),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 11,
          crossAxisSpacing: 11,
          childAspectRatio: 1.5,
          children: [
            _workspace(Icons.query_stats_rounded, 'Markets', 'Market intelligence',
                () => setState(() => selected = 1)),
            _workspace(Icons.psychology_outlined, 'Research', 'AI insights',
                () => _showMessage('Research workspace is planned next.')),
            _workspace(Icons.memory_rounded, 'Memory', 'Knowledge storage',
                () => setState(() => selected = 2)),
            _workspace(Icons.settings_outlined, 'Settings', 'System controls',
                () => setState(() => selected = 3)),
          ],
        ),
        const SizedBox(height: 22),
        const _SectionTitle(title: 'SYSTEM STATUS', trailing: 'INITIAL SETUP'),
        const SizedBox(height: 12),
        _statusRow(Icons.phone_android, 'Mobile voice interface', 'READY', cyan),
        _statusRow(
          Icons.cloud_outlined,
          'ASTRA backend',
          _backendStatus,
          _backendStatusColor,
        ),
        _statusRow(Icons.auto_awesome, 'AI services', 'PENDING', muted),
        _statusRow(Icons.storage_outlined, 'Shared memory', 'PENDING', muted),
      ],
    );
  }

  Widget _workspace(
    IconData icon,
    String title,
    String subtitle,
    VoidCallback onTap,
  ) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: panel,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: line),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: cyan, size: 23),
            const Spacer(),
            Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            Text(subtitle, style: const TextStyle(color: muted, fontSize: 10)),
          ],
        ),
      ),
    );
  }

  Widget _statusRow(
    IconData icon,
    String title,
    String status,
    Color statusColor,
  ) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 13),
      decoration: BoxDecoration(
        color: panel,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: line),
      ),
      child: Row(
        children: [
          Icon(icon, color: muted, size: 18),
          const SizedBox(width: 11),
          Expanded(child: Text(title, style: const TextStyle(fontSize: 12))),
          Text(
            status,
            style: TextStyle(
              color: statusColor,
              fontSize: 9,
              letterSpacing: .5,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }

  Widget _marketsPage() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text('MARKET INTELLIGENCE',
            style: TextStyle(color: cyan, fontSize: 10, letterSpacing: 2)),
        const SizedBox(height: 10),
        const Text('Markets', style: TextStyle(fontSize: 30, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        const Text(
          'Your market workspace will connect to ASTRA market services.',
          style: TextStyle(color: muted, height: 1.5),
        ),
        const SizedBox(height: 22),
        _marketCard('Watchlist', 'Connect your selected instruments', Icons.visibility_outlined),
        _marketCard('Charts & patterns', 'Technical analysis and historical patterns', Icons.show_chart),
        _marketCard('Research', 'News, fundamentals and sector context', Icons.travel_explore),
        _marketCard('Risk & uncertainty', 'Confidence and risk indicators', Icons.shield_outlined),
        const SizedBox(height: 14),
        const Text(
          'No live prices are shown until a data source is connected.',
          style: TextStyle(color: muted, fontSize: 11),
        ),
      ],
    );
  }

  Widget _marketCard(String title, String subtitle, IconData icon) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(17),
      decoration: BoxDecoration(
        color: panel,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: line),
      ),
      child: Row(
        children: [
          Icon(icon, color: cyan, size: 25),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 5),
                Text(subtitle, style: const TextStyle(color: muted, fontSize: 11)),
              ],
            ),
          ),
          const Icon(Icons.chevron_right, color: muted),
        ],
      ),
    );
  }

  Widget _memoryPage() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text('KNOWLEDGE ENGINE',
            style: TextStyle(color: cyan, fontSize: 10, letterSpacing: 2)),
        const SizedBox(height: 10),
        const Text('ASTRA Memory',
            style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold)),
        const SizedBox(height: 10),
        const Text(
          'Designed to connect conversation context with stored knowledge and historical market patterns.',
          style: TextStyle(color: muted, height: 1.6),
        ),
        const SizedBox(height: 22),
        _memoryCard(Icons.forum_outlined, 'Conversation memory',
            'Context from conversations'),
        _memoryCard(Icons.candlestick_chart, 'Historical patterns',
            'Market pattern storage and retrieval'),
        _memoryCard(Icons.hub_outlined, 'Knowledge retrieval',
            'Search across stored information'),
        _memoryCard(Icons.sync_rounded, 'Shared user context',
            'Backend-based synchronisation for the two authorised users'),
        const SizedBox(height: 14),
        const Text(
          'Memory services are not connected to this screen yet.',
          style: TextStyle(color: muted, fontSize: 11),
        ),
      ],
    );
  }

  Widget _memoryCard(IconData icon, String title, String subtitle) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: panel,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(color: line),
      ),
      child: Row(
        children: [
          Icon(icon, color: cyan, size: 24),
          const SizedBox(width: 13),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 5),
                Text(subtitle, style: const TextStyle(color: muted, fontSize: 11)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _settingsPage() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text('CONFIGURATION',
            style: TextStyle(color: cyan, fontSize: 10, letterSpacing: 2)),
        const SizedBox(height: 10),
        const Text('Settings',
            style: TextStyle(fontSize: 30, fontWeight: FontWeight.bold)),
        const SizedBox(height: 20),
        _settingsTile(Icons.palette_outlined, 'Appearance', 'Dark interface'),
        _settingsTile(
          Icons.dns_outlined,
          'Backend connection',
          _backendHealth == null
              ? (_backendError ?? 'Checking ${_apiClient.baseUrl}')
              : '${_backendHealth!.status.toUpperCase()} · ${_apiClient.baseUrl}',
        ),
        _settingsTile(
          Icons.mic_none,
          'Voice assistant',
          _backendHealth?.isReady == true
              ? 'Ready to send recognised speech'
              : 'Waiting for a ready backend',
        ),
        const SizedBox(height: 4),
        FilledButton.icon(
          onPressed: _checkingBackend ? null : _checkBackendHealth,
          icon: const Icon(Icons.refresh),
          label: Text(_checkingBackend ? 'Checking backend…' : 'Check backend connection'),
        ),
        const SizedBox(height: 18),
        const Text('DEVICE SECURITY',
            style: TextStyle(color: cyan, fontSize: 10, letterSpacing: 2)),
        const SizedBox(height: 10),
        _settingsTile(
          Icons.phonelink_lock_outlined,
          'Device pairing',
          AstraSessionStore.instance.isPaired
              ? 'Paired as ${AstraSessionStore.instance.session!.displayName} · '
                  '${AstraSessionStore.instance.session!.deviceName}'
              : 'Not paired. Generate a code on the ASTRA desktop.',
        ),
        if (AstraSessionStore.instance.session case final session?)
          _settingsTile(
            Icons.schedule_outlined,
            'Session expiry',
            '${session.expiresAt.toLocal()} · device ${session.deviceUeid}',
          ),
        FilledButton.icon(
          onPressed: _openPairingDialog,
          icon: const Icon(Icons.qr_code_2),
          label: Text(
            AstraSessionStore.instance.isPaired
                ? 'Re-pair this device'
                : 'Pair this device',
          ),
        ),
        if (_backendHealth != null && _backendHealth!.services.isNotEmpty) ...[
          const SizedBox(height: 18),
          const Text('DEPENDENCY STATUS',
              style: TextStyle(color: cyan, fontSize: 10, letterSpacing: 2)),
          const SizedBox(height: 10),
          for (final entry in _backendHealth!.services.entries)
            _settingsTile(
              Icons.storage_outlined,
              entry.key,
              entry.value.toUpperCase(),
            ),
        ],
        const SizedBox(height: 4),
        _settingsTile(Icons.security_outlined, 'Security',
            'Bearer sessions, pairing codes and ownership checks are enforced by the backend'),
        _settingsTile(Icons.info_outline, 'About ASTRA', 'Personal AI Operating System'),
      ],
    );
  }

  Widget _settingsTile(IconData icon, String title, String subtitle) {
    return Container(
      margin: const EdgeInsets.only(bottom: 11),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: panel,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(color: line),
      ),
      child: Row(
        children: [
          Icon(icon, color: cyan),
          const SizedBox(width: 13),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 5),
                Text(subtitle, style: const TextStyle(color: muted, fontSize: 11)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _bottomNavigation() {
    const icons = [
      Icons.blur_on_rounded,
      Icons.show_chart_rounded,
      Icons.memory_rounded,
      Icons.settings_outlined,
    ];

    return Container(
      padding: const EdgeInsets.fromLTRB(8, 10, 8, 8),
      decoration: const BoxDecoration(
        color: Color(0xFF0B1019),
        border: Border(top: BorderSide(color: line)),
      ),
      child: Row(
        children: List.generate(pages.length, (i) {
          final active = selected == i;
          return Expanded(
            child: InkWell(
              onTap: () => setState(() {
                selected = i;
                _voiceController.stopListening(onChanged: _refreshVoiceUi);
              }),
              borderRadius: BorderRadius.circular(13),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 7),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(icons[i], color: active ? cyan : muted, size: 22),
                    const SizedBox(height: 5),
                    Text(
                      pages[i],
                      style: TextStyle(
                        color: active ? cyan : muted,
                        fontSize: 9,
                        fontWeight: active ? FontWeight.w700 : FontWeight.normal,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Container(
                      width: active ? 15 : 4,
                      height: 3,
                      decoration: BoxDecoration(
                        color: active ? cyan : Colors.transparent,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        }),
      ),
    );
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: panel,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String title;
  final String trailing;

  const _SectionTitle({required this.title, required this.trailing});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Text(
          title,
          style: const TextStyle(
            fontSize: 10,
            letterSpacing: 1.4,
            fontWeight: FontWeight.w700,
          ),
        ),
        const Spacer(),
        Text(trailing, style: const TextStyle(color: muted, fontSize: 9)),
      ],
    );
  }
}

class HolographicCore extends StatelessWidget {
  const HolographicCore({super.key});

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      painter: _CorePainter(),
      child: const SizedBox(width: 260, height: 225),
    );
  }
}

class _CorePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;

    // Soft outer glow.
    canvas.drawCircle(
      center,
      76,
      Paint()
        ..color = cyan.withValues(alpha: .035)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 24),
    );

    // Orbital rings.
    for (int i = 0; i < 5; i++) {
      paint
        ..color = cyan.withValues(alpha: .14 + i * .035)
        ..strokeWidth = i == 2 ? 1.3 : .7;
      canvas.drawOval(
        Rect.fromCenter(
          center: center,
          width: 90 + i * 25.0,
          height: 40 + i * 22.0,
        ),
        paint,
      );
    }

    // Core.
    canvas.drawCircle(
      center,
      39,
      Paint()
        ..shader = const RadialGradient(
          colors: [
            Color(0xFFB8FAFF),
            Color(0xFF42DDF7),
            Color(0xFF123A58),
            Color(0x00101A2B),
          ],
          stops: [0, .17, .55, 1],
        ).createShader(Rect.fromCircle(center: center, radius: 39)),
    );

    canvas.drawCircle(
      center,
      39,
      Paint()
        ..color = cyan.withValues(alpha: .85)
        ..style = PaintingStyle.stroke
        ..strokeWidth = .8,
    );

    // Floating nodes.
    final nodes = [
      Offset(center.dx - 75, center.dy - 36),
      Offset(center.dx + 85, center.dy - 18),
      Offset(center.dx - 55, center.dy + 58),
      Offset(center.dx + 43, center.dy + 68),
      Offset(center.dx + 8, center.dy - 91),
    ];

    for (final node in nodes) {
      canvas.drawLine(
        center,
        node,
        Paint()
          ..color = cyan.withValues(alpha: .20)
          ..strokeWidth = .7,
      );
      canvas.drawCircle(
        node,
        2.4,
        Paint()..color = cyan.withValues(alpha: .9),
      );
    }

    // Base light.
    canvas.drawOval(
      Rect.fromCenter(
        center: Offset(center.dx, size.height - 14),
        width: 150,
        height: 8,
      ),
      Paint()
        ..color = cyan.withValues(alpha: .12)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9),
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
