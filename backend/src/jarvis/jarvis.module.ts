import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AuditModule } from '../audit/audit.module';
import { UeidModule } from '../common/ueid/ueid.module';
import { ConversationModule } from '../conversation/conversation.module';
import { EventsModule } from '../events/events.module';
import { MessageModule } from '../message/message.module';
import { JARVIS_RESPONSE_PROVIDER } from './contracts/jarvis-turn.types';
import { JarvisActionController } from './actions/jarvis-action.controller';
import { JarvisActionService } from './actions/jarvis-action.service';
import { JarvisDeviceController } from './devices/jarvis-device.controller';
import { JarvisDeviceService } from './devices/jarvis-device.service';
import { JarvisController } from './jarvis.controller';
import { JarvisContextService } from './jarvis-context.service';
import { JarvisPersonaService } from './jarvis-persona.service';
import { JarvisService } from './jarvis.service';
import { JarvisTtsController } from './jarvis-tts.controller';
import { FishAudioTtsService } from './fish-audio-tts.service';
import { GroqJarvisResponseProvider } from './groq-jarvis-response.provider';
import { GroqSpeechTranscriptionService } from './groq-speech-transcription.service';
import { OllamaJarvisResponseProvider } from './ollama-jarvis-response.provider';
import { JarvisTranscriptionController } from './jarvis-transcription.controller';

@Module({
  imports: [
    AuditModule,
    ConversationModule,
    EventsModule,
    MessageModule,
    UeidModule,
  ],
  controllers: [
    JarvisController,
    JarvisActionController,
    JarvisDeviceController,
    JarvisTtsController,
    JarvisTranscriptionController,
  ],
  providers: [
    JarvisService,
    JarvisContextService,
    JarvisPersonaService,
    JarvisActionService,
    JarvisDeviceService,
    FishAudioTtsService,
    // Register supported providers (Groq cloud, Ollama local)
    GroqJarvisResponseProvider,
    GroqSpeechTranscriptionService,
    OllamaJarvisResponseProvider,
    // Dynamic provider selection based on AI_PROVIDER env config (defaults to Groq).
    {
      provide: JARVIS_RESPONSE_PROVIDER,
      useFactory: (
        configService: ConfigService,
        groq: GroqJarvisResponseProvider,
        ollama: OllamaJarvisResponseProvider,
      ) => {
        const provider = configService
          .get<string>('ai.provider')
          ?.toLowerCase();
        switch (provider) {
          case 'ollama':
            return ollama;
          case 'groq':
          default:
            return groq;
        }
      },
      inject: [
        ConfigService,
        GroqJarvisResponseProvider,
        OllamaJarvisResponseProvider,
      ],
    },
  ],
  exports: [
    JarvisService,
    JarvisDeviceService,
    FishAudioTtsService,
    JARVIS_RESPONSE_PROVIDER,
  ],
})
export class JarvisModule {}
