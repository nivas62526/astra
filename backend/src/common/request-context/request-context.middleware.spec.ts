import { RequestContextMiddleware } from './request-context.middleware';
import { RequestContextService } from './request-context.service';

describe('RequestContextMiddleware', () => {
  let middleware: RequestContextMiddleware;
  let requestContext: RequestContextService;

  beforeEach(() => {
    requestContext = new RequestContextService();
    middleware = new RequestContextMiddleware(requestContext);
  });

  function createRequest(headers: Record<string, string> = {}) {
    return {
      method: 'GET',
      originalUrl: '/api/v1/health',
      header: (name: string) => headers[name.toLowerCase()],
    } as any;
  }

  function createResponse() {
    const headers: Record<string, string> = {};

    return {
      setHeader: jest.fn((name: string, value: string) => {
        headers[name] = value;
      }),
      headers,
    } as any;
  }

  it('should preserve valid request and trace IDs', () => {
    const request = createRequest({
      'x-request-id': 'REQ-client',
      'x-trace-id': 'TRC-client',
    });

    const response = createResponse();
    const next = jest.fn();

    middleware.use(request, response, next);

    expect(response.headers['x-request-id']).toBe('REQ-client');
    expect(response.headers['x-trace-id']).toBe('TRC-client');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('should generate IDs when headers are missing', () => {
    const request = createRequest();
    const response = createResponse();
    const next = jest.fn();

    middleware.use(request, response, next);

    expect(response.headers['x-request-id']).toMatch(/^REQ-/);
    expect(response.headers['x-trace-id']).toMatch(/^TRC-/);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('should generate IDs when supplied headers are too long', () => {
    const longId = 'x'.repeat(201);

    const request = createRequest({
      'x-request-id': longId,
      'x-trace-id': longId,
    });

    const response = createResponse();
    const next = jest.fn();

    middleware.use(request, response, next);

    expect(response.headers['x-request-id']).toMatch(/^REQ-/);
    expect(response.headers['x-trace-id']).toMatch(/^TRC-/);
  });

  it('should trim valid supplied IDs', () => {
    const request = createRequest({
      'x-request-id': '  REQ-trimmed  ',
      'x-trace-id': '  TRC-trimmed  ',
    });

    const response = createResponse();
    const next = jest.fn();

    middleware.use(request, response, next);

    expect(response.headers['x-request-id']).toBe('REQ-trimmed');
    expect(response.headers['x-trace-id']).toBe('TRC-trimmed');
  });

  it('should place request information inside AsyncLocalStorage', () => {
    const request = createRequest({
      'x-request-id': 'REQ-test',
      'x-trace-id': 'TRC-test',
    });

    const response = createResponse();
    const next = jest.fn(() => {
      const context = requestContext.get();

      expect(context?.requestId).toBe('REQ-test');
      expect(context?.traceId).toBe('TRC-test');
      expect(context?.method).toBe('GET');
      expect(context?.path).toBe('/api/v1/health');
    });

    middleware.use(request, response, next);
  });
});
