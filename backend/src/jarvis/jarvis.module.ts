import { Module } from '@nestjs/common';

import { AuditModule } from '../audit/audit.module';
import { UeidModule } from '../common/ueid/ueid.module';
import { ConversationModule } from '../conversation/conversation.module';
import { EventsModule } from '../events/events.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { MessageModule } from '../message/message.module';
import { AssistantResponseRouter } from './assistant-response-router.service';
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
    KnowledgeModule,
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
    AssistantResponseRouter,
  ],
  exports: [
    JarvisService,
    JarvisDeviceService,
    FishAudioTtsService,
    AssistantResponseRouter,
  ],
})
export class JarvisModule {}
