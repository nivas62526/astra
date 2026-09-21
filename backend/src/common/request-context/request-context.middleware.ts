import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { RequestContextService } from './request-context.service';

const MAX_IDENTIFIER_LENGTH = 200;

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly requestContext: RequestContextService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const requestId = this.getIdentifier(request, 'x-request-id', 'REQ');
    const traceId = this.getIdentifier(request, 'x-trace-id', 'TRC');

    response.setHeader('x-request-id', requestId);
    response.setHeader('x-trace-id', traceId);

    this.requestContext.run(
      {
        requestId,
        traceId,
        timestamp: new Date().toISOString(),
        method: request.method,
        path: request.originalUrl,
      },
      next,
    );
  }

  private getIdentifier(
    request: Request,
    header: string,
    prefix: string,
  ): string {
    const value = request.header(header)?.trim();

    if (value && value.length <= MAX_IDENTIFIER_LENGTH) {
      return value;
    }

    return `${prefix}-${randomUUID()}`;
  }
}
