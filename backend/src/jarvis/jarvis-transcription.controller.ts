import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
  Version,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { RequirePermission } from '../identity/require-permission.decorator';
import {
  GroqSpeechTranscriptionService,
  SpeechAudioUpload,
} from './groq-speech-transcription.service';

@Controller('jarvis')
export class JarvisTranscriptionController {
  constructor(
    private readonly transcriptionService: GroqSpeechTranscriptionService,
  ) {}

  /**
   * POST /api/v1/jarvis/transcriptions
   *
   * Accepts a short browser recording in memory. The recording is forwarded to
   * the configured provider and is never persisted locally.
   */
  @Post('transcriptions')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jarvis', 'WRITE')
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: {
        files: 1,
        fileSize: GroqSpeechTranscriptionService.MAX_AUDIO_BYTES,
      },
    }),
  )
  transcribe(
    @UploadedFile() audio: SpeechAudioUpload | undefined,
    @Body('language') language?: string,
  ) {
    if (!audio) {
      throw new BadRequestException('An audio recording is required.');
    }
    return this.transcriptionService.transcribe(audio, language);
  }
}
