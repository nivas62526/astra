import { of } from 'rxjs';
import { ApiResponseInterceptor } from './api-response.interceptor';

describe('ApiResponseInterceptor', () => {
  it('should wrap handler data in the standard success response', (done) => {
    const requestContext = {
      require: jest.fn().mockReturnValue({
        requestId: 'REQ-test',
        traceId: 'TRC-test',
      }),
    };

    const interceptor = new ApiResponseInterceptor(
      requestContext as any,
    );

    const next = {
      handle: () => of({ message: 'hello' }),
    };

    const result = interceptor.intercept(
      {} as any,
      next as any,
    );

    result.subscribe((response) => {
      expect(response.success).toBe(true);
      expect(response.data).toEqual({
        message: 'hello',
      });

      expect(response.meta.requestId).toBe('REQ-test');
      expect(response.meta.traceId).toBe('TRC-test');
      expect(response.meta.timestamp).toEqual(
        expect.any(String),
      );

      expect(requestContext.require).toHaveBeenCalledTimes(1);

      done();
    });
  });

  it('should preserve null handler data', (done) => {
    const requestContext = {
      require: jest.fn().mockReturnValue({
        requestId: 'REQ-null',
        traceId: 'TRC-null',
      }),
    };

    const interceptor = new ApiResponseInterceptor(
      requestContext as any,
    );

    const next = {
      handle: () => of(null),
    };

    interceptor
      .intercept({} as any, next as any)
      .subscribe((response) => {
        expect(response.success).toBe(true);
        expect(response.data).toBeNull();
        expect(response.meta.requestId).toBe('REQ-null');
        expect(response.meta.traceId).toBe('TRC-null');

        done();
      });
  });
});
