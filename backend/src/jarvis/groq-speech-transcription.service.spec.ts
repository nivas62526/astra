import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { GroqSpeechTranscriptionService } from './groq-speech-transcription.service';

describe('GroqSpeechTranscriptionService', () => {
  let configService: Partial<ConfigService>;
  let service: GroqSpeechTranscriptionService;

  const audio = {
    buffer: Buffer.from('webm-audio-bytes'),
    mimetype: 'audio/webm;codecs=opus',
    size: 16,
    originalname: 'recording.webm',
  };

  beforeEach(() => {
    configService = {
      get: jest.fn((key: string) => {
        const values: Record<string, unknown> = {
          'ai.speechToText.provider': 'groq',
          'ai.speechToText.apiKey': 'test-groq-key',
          'ai.speechToText.baseUrl': 'https://api.groq.com/openai/v1',
          'ai.speechToText.model': 'whisper-large-v3-turbo',
          'ai.speechToText.requestTimeoutMs': 30_000,
        };
        return values[key];
      }),
    };
    service = new GroqSpeechTranscriptionService(
      configService as ConfigService,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('sends the recording to Groq as an OpenAI-compatible multipart request', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ text: 'Open the calendar' }),
    } as Response);

    await expect(service.transcribe(audio)).resolves.toEqual({
      text: 'Open the calendar',
      provider: 'groq:whisper-large-v3-turbo',
    });

    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    expect(options).toMatchObject({
      method: 'POST',
      headers: { Authorization: 'Bearer test-groq-key' },
    });
    const form = options?.body as FormData;
    expect(form.get('model')).toBe('whisper-large-v3-turbo');
    expect(form.get('response_format')).toBe('json');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });

  it('rejects unsupported formats before contacting the provider', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    await expect(
      service.transcribe({ ...audio, mimetype: 'video/mp4' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects recordings larger than the bounded upload limit', async () => {
    await expect(
      service.transcribe({
        ...audio,
        size: GroqSpeechTranscriptionService.MAX_AUDIO_BYTES + 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not allow transcription without the configured Groq provider', async () => {
    (configService.get as jest.Mock).mockImplementation((key: string) =>
      key === 'ai.speechToText.provider' ? 'ollama' : null,
    );

    await expect(service.transcribe(audio)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('maps a provider rate limit to a safe service-unavailable response', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 429,
    } as Response);

    await expect(service.transcribe(audio)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
