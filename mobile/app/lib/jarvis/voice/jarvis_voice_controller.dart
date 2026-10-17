import 'package:flutter_tts/flutter_tts.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../jarvis_api_client.dart';

enum JarvisVoiceState { idle, listening, sending, speaking, unavailable, error }

class JarvisVoiceController {
  JarvisVoiceController({
    JarvisApiClient? apiClient,
    SpeechToText? speechToText,
    FlutterTts? textToSpeech,
  })  : _apiClient = apiClient ?? JarvisApiClient(),
        _ownsApiClient = apiClient == null,
        _speechToText = speechToText ?? SpeechToText(),
        _textToSpeech = textToSpeech ?? FlutterTts();

  final JarvisApiClient _apiClient;
  final bool _ownsApiClient;
  final SpeechToText _speechToText;
  final FlutterTts _textToSpeech;

  JarvisVoiceState state = JarvisVoiceState.idle;
  String transcript = '';
  String statusMessage = 'Ready for your command';
  String? conversationUeid;
  bool _turnInFlight = false;

  bool get isListening => state == JarvisVoiceState.listening;

  Future<void> startListening({required void Function() onChanged}) async {
    if (_turnInFlight) {
      return;
    }

    await _textToSpeech.stop();
    final available = await _speechToText.initialize(
      onStatus: (status) {
        if (status == 'done' && isListening) {
          _finishListening(onChanged: onChanged);
        }
      },
      onError: (error) {
        state = JarvisVoiceState.error;
        statusMessage = 'Voice recognition error: ${error.errorMsg}';
        onChanged();
      },
    );

    if (!available) {
      state = JarvisVoiceState.unavailable;
      statusMessage = 'Microphone or speech recognition permission is unavailable.';
      onChanged();
      return;
    }

    transcript = '';
    state = JarvisVoiceState.listening;
    statusMessage = 'Listening… tap again when you are done.';
    onChanged();
    await _speechToText.listen(onResult: _handleSpeechResult);
  }

  Future<void> stopListening({required void Function() onChanged}) async {
    if (!isListening) {
      return;
    }
    await _speechToText.stop();
    await _finishListening(onChanged: onChanged);
  }

  Future<void> _finishListening({required void Function() onChanged}) async {
    if (_turnInFlight || !isListening) {
      return;
    }

    if (transcript.trim().isEmpty) {
      state = JarvisVoiceState.idle;
      statusMessage = 'No speech was recognised. Please try again.';
      onChanged();
      return;
    }

    _turnInFlight = true;
    state = JarvisVoiceState.sending;
    statusMessage = 'Sending your command to ASTRA…';
    onChanged();

    try {
      final result = await _apiClient.submitTurn(
        message: transcript.trim(),
        conversationUeid: conversationUeid,
      );
      conversationUeid = result.conversationUeid;
      final reply = result.assistant.message?.trim();

      if (result.assistant.status == 'COMPLETED' && reply != null && reply.isNotEmpty) {
        state = JarvisVoiceState.speaking;
        statusMessage = reply;
        onChanged();
        await _speak(reply);
        state = JarvisVoiceState.idle;
        statusMessage = 'Ready for your command';
      } else {
        state = JarvisVoiceState.unavailable;
        statusMessage = result.limitations.isNotEmpty
            ? result.limitations.first
            : 'JARVIS received your command, but no response provider is available.';
      }
    } on JarvisApiException catch (error) {
      state = JarvisVoiceState.error;
      statusMessage = error.message;
    } catch (_) {
      state = JarvisVoiceState.error;
      statusMessage = 'Could not reach the ASTRA backend. Check the backend address and connection.';
    } finally {
      _turnInFlight = false;
      onChanged();
    }
  }

  void _handleSpeechResult(SpeechRecognitionResult result) {
    transcript = result.recognizedWords;
  }

  Future<void> _speak(String text) async {
    await _textToSpeech.setLanguage('en-IN');
    await _textToSpeech.setSpeechRate(0.46);
    await _textToSpeech.awaitSpeakCompletion(true);
    await _textToSpeech.speak(text);
  }

  Future<void> dispose() async {
    await _speechToText.stop();
    await _textToSpeech.stop();
    if (_ownsApiClient) {
      _apiClient.dispose();
    }
  }
}
