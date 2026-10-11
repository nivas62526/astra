import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  const createHost = (requestUrl = '/api/v1/test') => {
    const json = jest.fn();

    const response = {
      status: jest.fn().mockReturnValue({
        json,
      }),
    };

    const request = {
      url: requestUrl,
      method: 'GET',
    };

    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    };

    return {
      host,
      response,
      request,
      json,
    };
  };

  it('should handle standard HttpException', () => {
    const requestContext = {
      get: jest.fn().mockReturnValue({
        requestId: 'REQ-404',
        traceId: 'TRC-404',
      }),
    };

    const filter = new GlobalExceptionFilter(
      requestContext as any,
    );

    const { host, response, json } = createHost();

    filter.catch(
      new NotFoundException('Resource not found'),
      host as any,
    );

    expect(response.status).toHaveBeenCalledWith(
      HttpStatus.NOT_FOUND,
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: HttpStatus.NOT_FOUND,
        message: 'Resource not found',
        errorCode: 'NOT_FOUND',
        requestId: 'REQ-404',
        traceId: 'TRC-404',
        path: '/api/v1/test',
        method: 'GET',
        timestamp: expect.any(String),
      }),
    );
  });

  it('should return VALIDATION_FAILED for validation errors', () => {
    const requestContext = {
      get: jest.fn().mockReturnValue({
        requestId: 'REQ-validation',
        traceId: 'TRC-validation',
      }),
    };

    const filter = new GlobalExceptionFilter(
      requestContext as any,
    );

    const { host, response, json } = createHost();

    const exception = new BadRequestException([
      'name must be a string',
      'email must be valid',
    ]);

    filter.catch(exception, host as any);

    expect(response.status).toHaveBeenCalledWith(
      HttpStatus.BAD_REQUEST,
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: HttpStatus.BAD_REQUEST,
        message: [
          'name must be a string',
          'email must be valid',
        ],
        errorCode: 'VALIDATION_FAILED',
        requestId: 'REQ-validation',
        traceId: 'TRC-validation',
      }),
    );
  });

  it('should handle unknown exceptions as internal server errors', () => {
    const requestContext = {
      get: jest.fn().mockReturnValue({
        requestId: 'REQ-500',
        traceId: 'TRC-500',
      }),
    };

    const filter = new GlobalExceptionFilter(
      requestContext as any,
    );

    const { host, response, json } = createHost();

    filter.catch(
      new Error('database exploded'),
      host as any,
    );

    expect(response.status).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Internal server error',
        errorCode: 'INTERNAL_SERVER_ERROR',
        requestId: 'REQ-500',
        traceId: 'TRC-500',
      }),
    );
  });

  it('should use UNKNOWN identifiers when request context is unavailable', () => {
    const requestContext = {
      get: jest.fn().mockReturnValue(undefined),
    };

    const filter = new GlobalExceptionFilter(
      requestContext as any,
    );

    const { host, json } = createHost('/test');

    filter.catch(
      new HttpException('Forbidden', HttpStatus.FORBIDDEN),
      host as any,
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'UNKNOWN',
        traceId: 'UNKNOWN',
        statusCode: HttpStatus.FORBIDDEN,
        message: 'Forbidden',
        errorCode: 'FORBIDDEN',
      }),
    );
  });
});
