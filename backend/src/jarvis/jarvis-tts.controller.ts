import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  Version,
} from '@nestjs/common';
import type { Response } from 'express';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { RequirePermission } from '../identity/require-permission.decorator';
import { FishAudioTtsService } from './fish-audio-tts.service';

export class SynthesizeSpeechDto {
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  text: string;
}

/**
 * JARVIS Text-to-Speech Controller.
 *
 * POST /api/v1/jarvis/tts
 *
 * Accepts a text payload and returns an MP3 audio stream.
 * If Fish Audio is not configured, returns a 503 with an error message.
 * Clients should treat TTS as optional — always display the text response.
 */
@Controller('jarvis')
export class JarvisTtsController {
  constructor(private readonly ttsService: FishAudioTtsService) {}

  @Post('tts')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jarvis', 'WRITE')
  async synthesize(
    @Body() dto: SynthesizeSpeechDto,
    @Res() res: Response,
  ): Promise<void> {
    if (!this.ttsService.isConfigured()) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        success: false,
        error:
          'Fish Audio TTS is not configured. Set FISH_AUDIO_API_KEY in the backend environment.',
      });
      return;
    }

    const result = await this.ttsService.synthesize(dto.text);

    if (!result.success || !result.audio) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        success: false,
        error: result.error ?? 'Speech synthesis failed.',
      });
      return;
    }

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Length', result.audio.length);
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.audio);
  }
}
