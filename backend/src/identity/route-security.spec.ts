// Prevent ESM parse errors from @nestjs/event-emitter in Jest's CJS transform.
jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class EventEmitter2 {},
}));

import { REQUIRED_PERMISSIONS } from './require-permission.decorator';
import { IS_PUBLIC_ROUTE } from './public.decorator';
import { AppController } from '../app.controller';
import { ConversationController } from '../conversation/conversation.controller';
import { HealthController } from '../health/health.controller';
import { JarvisController } from '../jarvis/jarvis.controller';
import { KnowledgeController } from '../knowledge/knowledge.controller';
import { MessageController } from '../message/message.controller';
import { ObservabilityController } from '../observability/observability.controller';

function permissionOf(
  controller: object,
  method: string,
): unknown {
  return Reflect.getMetadata(
    REQUIRED_PERMISSIONS,
    (controller as Record<string, unknown>)[method] as object,
  );
}

describe('HTTP route security metadata', () => {
  it('marks health, root, and operational metrics as explicit public routes', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_ROUTE, HealthController)).toBe(true);
    expect(Reflect.getMetadata(IS_PUBLIC_ROUTE, ObservabilityController)).toBe(
      true,
    );
    expect(
      Reflect.getMetadata(
        IS_PUBLIC_ROUTE,
        AppController.prototype.getHello,
      ),
    ).toBe(true);
  });

  it('requires conversation permissions for conversation reads and writes', () => {
    expect(permissionOf(ConversationController.prototype, 'create')).toEqual([
      { resource: 'conversation', action: 'WRITE' },
    ]);
    expect(permissionOf(ConversationController.prototype, 'findAll')).toEqual([
      { resource: 'conversation', action: 'READ' },
    ]);
    expect(permissionOf(ConversationController.prototype, 'findByUeid')).toEqual(
      [{ resource: 'conversation', action: 'READ' }],
    );
  });

  it('requires conversation permissions for message reads and writes', () => {
    expect(permissionOf(MessageController.prototype, 'create')).toEqual([
      { resource: 'conversation', action: 'WRITE' },
    ]);
    expect(permissionOf(MessageController.prototype, 'findAll')).toEqual([
      { resource: 'conversation', action: 'READ' },
    ]);
  });

  it('requires knowledge permissions for knowledge reads and writes', () => {
    expect(permissionOf(KnowledgeController.prototype, 'getStatus')).toEqual([
      { resource: 'knowledge', action: 'READ' },
    ]);
    expect(permissionOf(KnowledgeController.prototype, 'getSources')).toEqual([
      { resource: 'knowledge', action: 'READ' },
    ]);
    expect(permissionOf(KnowledgeController.prototype, 'getDocuments')).toEqual([
      { resource: 'knowledge', action: 'READ' },
    ]);
    expect(permissionOf(KnowledgeController.prototype, 'createSource')).toEqual([
      { resource: 'knowledge', action: 'WRITE' },
    ]);
    expect(
      permissionOf(KnowledgeController.prototype, 'createDocument'),
    ).toEqual([{ resource: 'knowledge', action: 'WRITE' }]);
  });

  it('keeps JARVIS turn submission permission-protected', () => {
    expect(permissionOf(JarvisController.prototype, 'submitTurn')).toEqual([
      { resource: 'jarvis', action: 'WRITE' },
    ]);
  });
});
