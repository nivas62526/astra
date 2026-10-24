import { Module } from '@nestjs/common';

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
import { OpenAiJarvisResponseProvider } from './openai-jarvis-response.provider';
import { JarvisService } from './jarvis.service';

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
  ],
  providers: [
    JarvisService,
    JarvisContextService,
    JarvisPersonaService,
    JarvisActionService,
    JarvisDeviceService,
    OpenAiJarvisResponseProvider,
    {
      provide: JARVIS_RESPONSE_PROVIDER,
      useExisting: OpenAiJarvisResponseProvider,
    },
  ],
  exports: [JarvisService, JarvisDeviceService, JARVIS_RESPONSE_PROVIDER],
})
export class JarvisModule {}
