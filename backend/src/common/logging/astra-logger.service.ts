import { Injectable, LoggerService } from '@nestjs/common';
import { RequestContextService } from '../request-context/request-context.service';

@Injectable()
export class AstraLoggerService implements LoggerService {
  constructor(private readonly requestContext: RequestContextService) {}

  log(message: unknown, context?: string): void {
    this.write('INFO', message, context);
  }

  error(message: unknown, trace?: string, context?: string): void {
    this.write('ERROR', { message, trace }, context);
  }

  warn(message: unknown, context?: string): void {
    this.write('WARN', message, context);
  }

  debug(message: unknown, context?: string): void {
    this.write('DEBUG', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.write('VERBOSE', message, context);
  }

  private write(level: string, message: unknown, context?: string): void {
    const request = this.requestContext.get();
    const entry = {
      service: 'ASTRA',
      level,
      context,
      requestId: request?.requestId,
      traceId: request?.traceId,
      actorUeid: request?.actorUeid,
      timestamp: new Date().toISOString(),
      message,
    };

    const serialized = JSON.stringify(entry);

    if (level === 'ERROR') {
      console.error(serialized);
    } else if (level === 'WARN') {
      console.warn(serialized);
    } else {
      console.log(serialized);
    }
  }
}
