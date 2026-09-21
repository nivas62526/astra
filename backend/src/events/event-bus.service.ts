import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { RequestContextService } from '../common/request-context/request-context.service';
import { AstraDomainEvent } from './domain-event.interface';

@Injectable()
export class EventBusService {
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly requestContext: RequestContextService,
  ) {}

  async publish<TPayload>(
    type: string,
    payload: TPayload,
  ): Promise<AstraDomainEvent<TPayload>> {
    const context = this.requestContext.get();
    const event: AstraDomainEvent<TPayload> = {
      id: `EVT-${randomUUID()}`,
      type,
      occurredAt: new Date().toISOString(),
      requestId: context?.requestId,
      traceId: context?.traceId,
      payload,
    };

    await this.eventEmitter.emitAsync(`astra.${type}`, event);
    return event;
  }
}
