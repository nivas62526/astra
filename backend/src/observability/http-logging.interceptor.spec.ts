import { CallHandler, ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { HttpLoggingInterceptor } from './http-logging.interceptor';

describe('HttpLoggingInterceptor', () => {
  const logger = {
    log: jest.fn(),
  };

  const requestContext = {
    get: jest.fn(),
  };

  const metrics = {
    recordRequest: jest.fn(),
  };

  const interceptor = new HttpLoggingInterceptor(
    logger as any,
    requestContext as any,
    metrics as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('records metrics and logs when the response finishes', () => {
    const finishHandlers: Array<() => void> = [];

    const response = {
      statusCode: 200,
      once: jest.fn((event: string, handler: () => void) => {
        if (event === 'finish') {
          finishHandlers.push(handler);
        }
      }),
    };

    const request = {
      method: 'GET',
      path: '/api/v1/health',
    };

    requestContext.get.mockReturnValue(request);

    const context = {
      switchToHttp: () => ({
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;

    const next: CallHandler = {
      handle: () => of({ success: true }),
    };

    const result = interceptor.intercept(context, next);

    expect(result).toBeDefined();
    expect(response.once).toHaveBeenCalledWith(
      'finish',
      expect.any(Function),
    );

    finishHandlers[0]();

    expect(metrics.recordRequest).toHaveBeenCalledWith(
      'GET',
      '/api/v1/health',
      200,
      expect.any(Number),
    );

    expect(logger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'http.request.completed',
        method: 'GET',
        path: '/api/v1/health',
        statusCode: 200,
        durationMs: expect.any(Number),
      }),
      'Http',
    );
  });

  it('does not record metrics or log when request context is unavailable', () => {
    const finishHandlers: Array<() => void> = [];

    const response = {
      statusCode: 200,
      once: jest.fn((event: string, handler: () => void) => {
        if (event === 'finish') {
          finishHandlers.push(handler);
        }
      }),
    };

    requestContext.get.mockReturnValue(undefined);

    const context = {
      switchToHttp: () => ({
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;

    const next: CallHandler = {
      handle: () => of({ success: true }),
    };

    interceptor.intercept(context, next);

    finishHandlers[0]();

    expect(metrics.recordRequest).not.toHaveBeenCalled();
    expect(logger.log).not.toHaveBeenCalled();
  });
});
