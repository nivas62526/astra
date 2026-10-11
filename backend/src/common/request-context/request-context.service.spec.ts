import { RequestContextService } from './request-context.service';
import { AstraRequestContext } from './request-context.interface';

describe('RequestContextService', () => {
  let service: RequestContextService;

  beforeEach(() => {
    service = new RequestContextService();
  });

  it('returns undefined outside a request context', () => {
    expect(service.get()).toBeUndefined();
  });

  it('runs code inside a request context', () => {
    const context: AstraRequestContext = {
      requestId: 'REQ-test',
      traceId: 'TRC-test',
      method: 'GET',
      path: '/api/v1/test',
      timestamp: '2026-09-20T00:00:00.000Z',
    };

    service.run(context, () => {
      expect(service.get()).toBe(context);
    });

    expect(service.get()).toBeUndefined();
  });

  it('returns the active context with require', () => {
    const context: AstraRequestContext = {
      requestId: 'REQ-test',
      traceId: 'TRC-test',
      method: 'GET',
      path: '/api/v1/test',
      timestamp: '2026-09-20T00:00:00.000Z',
    };

    service.run(context, () => {
      expect(service.require()).toBe(context);
    });
  });

  it('throws when require is called outside a request', () => {
    expect(() => service.require()).toThrow(
      'Request context is unavailable outside an HTTP request.',
    );
  });

  it('sets the actor on the active context', () => {
    const context: AstraRequestContext = {
      requestId: 'REQ-test',
      traceId: 'TRC-test',
      method: 'GET',
      path: '/api/v1/test',
      timestamp: '2026-09-20T00:00:00.000Z',
    };

    service.run(context, () => {
      service.setActor('USR-test');

      expect(service.get()?.actorUeid).toBe(
        'USR-test',
      );
    });
  });

  it('does nothing when setting an actor outside a request', () => {
    expect(() => {
      service.setActor('USR-test');
    }).not.toThrow();

    expect(service.get()).toBeUndefined();
  });
});
