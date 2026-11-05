import { BadRequestException } from '@nestjs/common';

import { JarvisTranscriptionController } from './jarvis-transcription.controller';
import { GroqSpeechTranscriptionService } from './groq-speech-transcription.service';

describe('JarvisTranscriptionController', () => {
  const transcriptionService = {
    transcribe: jest.fn(),
  };
  const controller = new JarvisTranscriptionController(
    transcriptionService as unknown as GroqSpeechTranscriptionService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('forwards an uploaded recording and optional language to the service', async () => {
    const audio = {
      buffer: Buffer.from('audio'),
      mimetype: 'audio/webm',
      size: 5,
    };
    transcriptionService.transcribe.mockResolvedValue({
      text: 'Hello ASTRA',
      provider: 'groq:whisper-large-v3-turbo',
    });

    await expect(controller.transcribe(audio, 'en')).resolves.toEqual({
      text: 'Hello ASTRA',
      provider: 'groq:whisper-large-v3-turbo',
    });
    expect(transcriptionService.transcribe).toHaveBeenCalledWith(audio, 'en');
  });

  it('rejects a multipart request without an audio field', () => {
    expect(() => controller.transcribe(undefined, 'en')).toThrow(
      BadRequestException,
    );
  });
});
