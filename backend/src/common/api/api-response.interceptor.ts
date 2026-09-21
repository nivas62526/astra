import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { RequestContextService } from '../request-context/request-context.service';
import { ApiSuccessResponse } from './api-response.interface';

@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  constructor(private readonly requestContext: RequestContextService) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiSuccessResponse<unknown>> {
    return next.handle().pipe(
      map((data: unknown) => {
        const request = this.requestContext.require();

        return {
          success: true,
          data,
          meta: {
            requestId: request.requestId,
            traceId: request.traceId,
            timestamp: new Date().toISOString(),
          },
        };
      }),
    );
  }
}
