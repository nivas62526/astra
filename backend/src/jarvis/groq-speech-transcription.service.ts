import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SpeechAudioUpload {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

export interface SpeechTranscription {
  text: string;
  provider: string;
}

/**
 * Converts a short, in-memory browser recording to text through Groq's
 * OpenAI-compatible speech-to-text endpoint. Recordings are never written to
 * ASTRA storage or logs.
 */
@Injectable()
export class GroqSpeechTranscriptionService {
  static readonly MAX_AUDIO_BYTES = 10 * 1024 * 1024;
  static readonly DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
  private static readonly allowedMimeTypes = new Map<string, string>([
    ['audio/webm', 'webm'],
    ['audio/ogg', 'ogg'],
    ['audio/wav', 'wav'],
    ['audio/x-wav', 'wav'],
    ['audio/mpeg', 'mp3'],
    ['audio/mp4', 'm4a'],
    ['audio/x-m4a', 'm4a'],
  ]);

  constructor(private readonly configService: ConfigService) {}

  async transcribe(
    audio: SpeechAudioUpload,
    language?: string,
  ): Promise<SpeechTranscription> {
    const provider = this.configService
      .get<string>('ai.speechToText.provider')
      ?.toLowerCase();
    const apiKey = this.configService.get<string>('ai.speechToText.apiKey');

    if (provider !== 'groq' || !apiKey) {
      throw new ServiceUnavailableException(
        'Speech transcription requires the configured Groq AI provider.',
      );
    }

    const extension = this.validateAudio(audio);
    const normalizedLanguage = this.normalizeLanguage(language);
    const baseUrl =
      this.configService.get<string>('ai.speechToText.baseUrl') ||
      GroqSpeechTranscriptionService.DEFAULT_BASE_URL;
    const model =
      this.configService.get<string>('ai.speechToText.model') ||
      'whisper-large-v3-turbo';
    const timeoutMs =
      this.configService.get<number>('ai.speechToText.requestTimeoutMs') ??
      30_000;

    const form = new FormData();
    form.append(
      'file',
      new Blob([Uint8Array.from(audio.buffer)], { type: audio.mimetype }),
      `astra-voice.${extension}`,
    );
    form.append('model', model);
    form.append('response_format', 'json');
    if (normalizedLanguage) form.append('language', normalizedLanguage);

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Speech transcription service could not be reached.',
      );
    }

    if (response.status === 429) {
      throw new ServiceUnavailableException(
        'Speech transcription is temporarily rate limited. Please try again shortly.',
      );
    }

    if (!response.ok) {
      throw new BadGatewayException(
        `Speech transcription service returned HTTP ${response.status}.`,
      );
    }

    const payload = (await response.json().catch(() => null)) as {
      text?: unknown;
    } | null;
    const text = typeof payload?.text === 'string' ? payload.text.trim() : '';

    if (!text) {
      throw new BadGatewayException(
        'Speech transcription service returned an empty transcript.',
      );
    }

    return { text, provider: `groq:${model}` };
  }

  private validateAudio(audio: SpeechAudioUpload): string {
    if (!audio?.buffer?.length || audio.size < 1) {
      throw new BadRequestException('A non-empty audio recording is required.');
    }
    if (audio.size > GroqSpeechTranscriptionService.MAX_AUDIO_BYTES) {
      throw new BadRequestException('Audio recording exceeds the 10 MB limit.');
    }

    const mimeType = audio.mimetype.split(';', 1)[0].trim().toLowerCase();
    const extension =
      GroqSpeechTranscriptionService.allowedMimeTypes.get(mimeType);
    if (!extension) {
      throw new BadRequestException(
        'Unsupported recording format. Use WebM, Ogg, WAV, MP3, or M4A audio.',
      );
    }

    return extension;
  }

  private normalizeLanguage(language?: string): string | undefined {
    if (!language) return undefined;
    const normalized = language.trim().toLowerCase();
    if (!/^[a-z]{2,3}(?:-[a-z]{2})?$/.test(normalized)) {
      throw new BadRequestException(
        'Speech language must be an ISO language code.',
      );
    }
    return normalized;
  }
}
