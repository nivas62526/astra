import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable } from 'rxjs';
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
    const request = this.requestContext.get();

    response.once('finish', () => {
      if (!request) {
        return;
      }

      const durationMs =
        Math.round((performance.now() - startedAt) * 100) / 100;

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
    });

    return next.handle();
  }
}
