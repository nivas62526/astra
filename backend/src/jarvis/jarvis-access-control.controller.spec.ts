// Prevent ESM parse errors from @nestjs/event-emitter in Jest's CJS transform.
jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class EventEmitter2 {},
}));

import { REQUIRED_PERMISSIONS } from '../identity/require-permission.decorator';
import { JarvisActionController } from './actions/jarvis-action.controller';
import { JarvisTtsController } from './jarvis-tts.controller';

describe('JARVIS privileged endpoint metadata', () => {
  const jarvisWrite = [{ resource: 'jarvis', action: 'WRITE' }];

  it('requires jarvis:WRITE before synthesizing speech', () => {
    expect(
      Reflect.getMetadata(
        REQUIRED_PERMISSIONS,
        JarvisTtsController.prototype.synthesize,
      ),
    ).toEqual(jarvisWrite);
  });

  it('requires jarvis:WRITE before creating an action preview', () => {
    expect(
      Reflect.getMetadata(
        REQUIRED_PERMISSIONS,
        JarvisActionController.prototype.preview,
      ),
    ).toEqual(jarvisWrite);
  });
});
