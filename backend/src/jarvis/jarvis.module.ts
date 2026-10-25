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
import { OpenAiJarvisResponseProvider } from './openai-jarvis-response.provider';
import { GroqJarvisResponseProvider } from './groq-jarvis-response.provider';
import { OllamaJarvisResponseProvider } from './ollama-jarvis-response.provider';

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
  ],
  providers: [
    JarvisService,
    JarvisContextService,
    JarvisPersonaService,
    JarvisActionService,
    JarvisDeviceService,
    FishAudioTtsService,
    // Register all providers so DI can instantiate them.
    OpenAiJarvisResponseProvider,
    GroqJarvisResponseProvider,
    OllamaJarvisResponseProvider,
    // Dynamic provider selection based on AI_PROVIDER env config.
    {
      provide: JARVIS_RESPONSE_PROVIDER,
      useFactory: (
        configService: ConfigService,
        groq: GroqJarvisResponseProvider,
        ollama: OllamaJarvisResponseProvider,
        openai: OpenAiJarvisResponseProvider,
      ) => {
        const provider = configService.get<string>('ai.provider')?.toLowerCase();
        switch (provider) {
          case 'groq':
            return groq;
          case 'ollama':
            return ollama;
          case 'openai':
          default:
            return openai;
        }
      },
      inject: [
        ConfigService,
        GroqJarvisResponseProvider,
        OllamaJarvisResponseProvider,
        OpenAiJarvisResponseProvider,
      ],
    },
  ],
  exports: [JarvisService, JarvisDeviceService, FishAudioTtsService, JARVIS_RESPONSE_PROVIDER],
})
export class JarvisModule {}

