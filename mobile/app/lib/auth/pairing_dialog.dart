import 'package:flutter/material.dart';

import 'astra_pairing_api_client.dart';

class PairingDialog extends StatefulWidget {
  const PairingDialog({super.key, this.apiClient});

  final AstraPairingApiClient? apiClient;

  @override
  State<PairingDialog> createState() => _PairingDialogState();
}

class _PairingDialogState extends State<PairingDialog> {
  late final AstraPairingApiClient _apiClient;
  late final bool _ownsClient;
  final _codeController = TextEditingController();
  late final TextEditingController _deviceIdController;
  final _nameController = TextEditingController(text: 'ASTRA Android');

  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _ownsClient = widget.apiClient == null;
    _apiClient = widget.apiClient ?? AstraPairingApiClient();
    _deviceIdController = TextEditingController(
      text: AstraPairingApiClient.suggestedDeviceId(),
    );
  }

  @override
  void dispose() {
    _codeController.dispose();
    _deviceIdController.dispose();
    _nameController.dispose();
    if (_ownsClient) {
      _apiClient.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final result = await _apiClient.claimPairing(
        code: _codeController.text,
        deviceId: _deviceIdController.text.trim(),
        displayName: _nameController.text.trim().isEmpty
            ? 'ASTRA Android'
            : _nameController.text.trim(),
      );
      if (!mounted) return;
      Navigator.of(context).pop(result);
    } on AstraPairingException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.message;
        _submitting = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Cannot reach the ASTRA backend. Check the API address.';
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Pair this device'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Ask the ASTRA desktop to generate a pairing code. '
              'Codes expire after five minutes and can be used once.',
              style: TextStyle(fontSize: 12, color: Color(0xFF8C9BAD)),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _codeController,
              autofocus: true,
              enabled: !_submitting,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(
                labelText: 'Pairing code',
                hintText: 'ABCD-EFGH',
              ),
              onSubmitted: (_) => _submit(),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _deviceIdController,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Device id'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _nameController,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Display name'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                style: const TextStyle(color: Colors.redAccent, fontSize: 12),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _submitting ? null : _submit,
          child: Text(_submitting ? 'Pairing…' : 'Pair'),
        ),
      ],
    );
  }
}
