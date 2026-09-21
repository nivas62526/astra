import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { RequestContextService } from '../request-context/request-context.service';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly requestContext: RequestContextService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();

    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : null;

    let message: string | string[] = 'Internal server error';

    if (typeof exceptionResponse === 'string') {
      message = exceptionResponse;
    } else if (
      exceptionResponse &&
      typeof exceptionResponse === 'object' &&
      'message' in exceptionResponse
    ) {
      const rawMessage = (exceptionResponse as { message?: unknown }).message;

      if (typeof rawMessage === 'string' || Array.isArray(rawMessage)) {
        message = rawMessage as string | string[];
      }
    }

    const requestContext = this.requestContext.get();
    const errorCode = this.getErrorCode(status, exceptionResponse);

    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      errorCode,
      requestId: requestContext?.requestId ?? 'UNKNOWN',
      traceId: requestContext?.traceId ?? 'UNKNOWN',
      path: request.url,
      method: request.method,
      timestamp: new Date().toISOString(),
    });
  }

  private getErrorCode(
    status: number,
    exceptionResponse: string | object | null,
  ): string {
    if (
      status === HttpStatus.BAD_REQUEST &&
      exceptionResponse &&
      typeof exceptionResponse === 'object' &&
      'message' in exceptionResponse &&
      Array.isArray(exceptionResponse.message)
    ) {
      return 'VALIDATION_FAILED';
    }

    return (
      HttpStatus[status as HttpStatus]
        ?.toString()
        .replaceAll(' ', '_')
        .toUpperCase() ?? 'INTERNAL_SERVER_ERROR'
    );
  }
}
