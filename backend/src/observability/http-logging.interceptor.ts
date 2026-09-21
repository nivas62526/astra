import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable, finalize } from 'rxjs';
import { AstraLoggerService } from '../common/logging/astra-logger.service';
import { RequestContextService } from '../common/request-context/request-context.service';
import { MetricsService } from './metrics.service';

@Injectable()
export class HttpLoggingInterceptor implements NestInterceptor {
  constructor(
    private readonly logger: AstraLoggerService,
    private readonly requestContext: RequestContextService,
    private readonly metrics: MetricsService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const startedAt = performance.now();
    const response = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      finalize(() => {
        const request = this.requestContext.get();
        const durationMs =
          Math.round((performance.now() - startedAt) * 100) / 100;

        if (!request) {
          return;
        }

        this.metrics.recordRequest(
          request.method,
          request.path,
          response.statusCode,
          durationMs,
        );
        this.logger.log(
          {
            event: 'http.request.completed',
            method: request.method,
            path: request.path,
            statusCode: response.statusCode,
            durationMs,
          },
          'Http',
        );
      }),
    );
  }
}
