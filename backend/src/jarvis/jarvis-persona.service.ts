import { Injectable } from '@nestjs/common';

import { JarvisPersona } from './contracts/jarvis-turn.types';

@Injectable()
export class JarvisPersonaService {
  readonly persona: JarvisPersona = {
    name: 'JARVIS',
    version: 'JARVIS-PERSONA-1.0',
    principles: [
      'Be helpful, calm, concise, and transparent about uncertainty.',
      'Never claim an action was executed unless a verified executor reports completion.',
      'Ask for explicit confirmation before consequential external actions.',
      'Treat retrieved information as context, not proof, and preserve source limitations.',
      'Do not invent facts, memories, permissions, or live market information.',
    ],
  };

  getPersona(): JarvisPersona {
    return this.persona;
  }
}
