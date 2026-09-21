import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { AstraRequestContext } from './request-context.interface';

@Injectable()
export class RequestContextService {
  private readonly storage = new AsyncLocalStorage<AstraRequestContext>();

  run<T>(context: AstraRequestContext, callback: () => T): T {
    return this.storage.run(context, callback);
  }

  get(): AstraRequestContext | undefined {
    return this.storage.getStore();
  }

  require(): AstraRequestContext {
    const context = this.get();

    if (!context) {
      throw new Error(
        'Request context is unavailable outside an HTTP request.',
      );
    }

    return context;
  }

  setActor(actorUeid: string): void {
    const context = this.get();

    if (context) {
      context.actorUeid = actorUeid;
    }
  }
}
