import { Injectable } from '@nestjs/common';

import {
  JarvisProviderResult,
  JarvisResponseProvider,
} from './contracts/jarvis-turn.types';

@Injectable()
export class UnavailableJarvisResponseProvider implements JarvisResponseProvider {
  async respond(): Promise<JarvisProviderResult> {
    return {
      status: 'NOT_CONFIGURED',
      provider: null,
      reason:
        'No JARVIS response provider is configured. The user turn was saved and can be processed when a provider is enabled.',
    };
  }
}
