import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { RequestContextService } from '../common/request-context/request-context.service';
import { IdentityService } from './identity.service';
import { AuthenticatedIdentity } from './identity.types';

export interface IdentityRequest extends Request {
  astraIdentity?: AuthenticatedIdentity;
}

@Injectable()
export class IdentityGuard implements CanActivate {
  constructor(
    private readonly identityService: IdentityService,
    private readonly requestContext: RequestContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IdentityRequest>();
    const identityUeid = request.header('x-astra-user-ueid')?.trim();

    if (!identityUeid) {
      return true;
    }

    const identity =
      await this.identityService.resolveActiveIdentity(identityUeid);

    request.astraIdentity = identity;
    this.requestContext.setActor(identity.ueid);

    return true;
  }
}
