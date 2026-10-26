import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Fish Audio TTS Adapter.
 *
 * Converts JARVIS text responses into natural speech audio using the
 * Fish Audio API (https://api.fish.audio/v1/tts).
 *
 * Configuration (backend/.env):
 *   FISH_AUDIO_API_KEY=your_fish_audio_api_key
 *   FISH_AUDIO_VOICE_ID=your_preferred_voice_id    (optional)
 *   FISH_AUDIO_MODEL=s2.1-pro-free                  (optional, defaults to free tier)
 *   FISH_AUDIO_BASE_URL=https://api.fish.audio      (optional override)
 *
 * Returns a Buffer of audio data (MP3 by default) or null if TTS is
 * unavailable. The JARVIS pipeline preserves text responses regardless
 * of TTS status.
 */

export interface TtsResult {
  /** Whether audio was generated successfully. */
  success: boolean;
  /** Raw audio buffer — MP3 by default. Null on failure. */
  audio: Buffer | null;
  /** MIME type of the audio. */
  contentType: string;
  /** Human-readable error if generation failed. */
  error?: string;
}

@Injectable()
export class FishAudioTtsService {
  private readonly logger = new Logger(FishAudioTtsService.name);

  static readonly DEFAULT_BASE_URL = 'https://api.fish.audio';
  static readonly DEFAULT_MODEL = 's2.1-pro-free';
  static readonly DEFAULT_FORMAT = 'mp3';

  constructor(private readonly configService: ConfigService) {}

  /** Check whether Fish Audio is configured and available. */
  isConfigured(): boolean {
    return !!this.configService.get<string>('tts.fishAudioApiKey');
  }

  /**
   * Generate speech audio from text.
   *
   * @param text The text to convert to speech.
   * @returns TtsResult with audio buffer on success, or error on failure.
   */
  async synthesize(text: string): Promise<TtsResult> {
    const apiKey = this.configService.get<string>('tts.fishAudioApiKey');
    if (!apiKey) {
      return {
        success: false,
        audio: null,
        contentType: 'audio/mpeg',
        error: 'Fish Audio API key is not configured. Set FISH_AUDIO_API_KEY in your environment.',
      };
    }

    if (!text || text.trim().length === 0) {
      return {
        success: false,
        audio: null,
        contentType: 'audio/mpeg',
        error: 'No text provided for speech synthesis.',
      };
    }

    const baseUrl =
      this.configService.get<string>('tts.fishAudioBaseUrl') ||
      FishAudioTtsService.DEFAULT_BASE_URL;
    const model =
      this.configService.get<string>('tts.fishAudioModel') ||
      FishAudioTtsService.DEFAULT_MODEL;
    const voiceId = this.configService.get<string>('tts.fishAudioVoiceId');
    const format = FishAudioTtsService.DEFAULT_FORMAT;

    try {
      let response = await this.requestSpeech({
        apiKey,
        baseUrl,
        model,
        format,
        text: text.trim(),
        voiceId,
      });

      // A saved reference voice can be temporarily unavailable at the
      // provider. Preserve conversational audio by retrying once with the
      // provider default voice, but never mask client or authentication errors.
      if (!response.ok && voiceId && response.status >= 500) {
        this.logger.warn(
          `Fish Audio reference voice returned HTTP ${response.status}; retrying once with the default voice.`,
        );
        response = await this.requestSpeech({
          apiKey,
          baseUrl,
          model,
          format,
          text: text.trim(),
        });
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        this.logger.warn(
          `Fish Audio TTS failed: HTTP ${response.status} — ${errorText}`,
        );
        return {
          success: false,
          audio: null,
          contentType: 'audio/mpeg',
          error: `Fish Audio returned HTTP ${response.status}.`,
        };
      }

      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = Buffer.from(arrayBuffer);

      if (audioBuffer.length === 0) {
        return {
          success: false,
          audio: null,
          contentType: 'audio/mpeg',
          error: 'Fish Audio returned an empty audio response.',
        };
      }

      return {
        success: true,
        audio: audioBuffer,
        contentType: 'audio/mpeg',
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(`Fish Audio TTS error: ${message}`);

      return {
        success: false,
        audio: null,
        contentType: 'audio/mpeg',
        error: `Fish Audio TTS failed: ${message}`,
      };
    }
  }

  private requestSpeech(input: {
    apiKey: string;
    baseUrl: string;
    model: string;
    format: string;
    text: string;
    voiceId?: string | null;
  }): Promise<Response> {
    const body: Record<string, unknown> = {
      text: input.text,
      format: input.format,
    };
    if (input.voiceId) body.reference_id = input.voiceId;

    return fetch(`${input.baseUrl}/v1/tts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        'Content-Type': 'application/json',
        model: input.model,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  }
}
