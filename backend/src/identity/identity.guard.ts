import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { RequestContextService } from '../common/request-context/request-context.service';
import { AuthService } from './auth.service';
import { IdentityService } from './identity.service';
import { AuthenticatedIdentity } from './identity.types';
import { IS_PUBLIC_ROUTE } from './public.decorator';

export interface IdentityRequest extends Request {
  astraIdentity?: AuthenticatedIdentity;
  astraSessionUeid?: string;
}

@Injectable()
export class IdentityGuard implements CanActivate {
  constructor(
    private readonly identityService: IdentityService,
    private readonly authService: AuthService,
    private readonly requestContext: RequestContextService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // WebSocket gateways authenticate their own protocol envelopes. Global
    // HTTP guards must not attempt to read HTTP headers from a socket context.
    if (context.getType() !== 'http') {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_ROUTE,
      [context.getHandler(), context.getClass()],
    );

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<IdentityRequest>();
    const authorization = request.header('authorization')?.trim();
    let identity: AuthenticatedIdentity;

    if (authorization) {
      const [scheme, token] = authorization.split(/\s+/, 2);

      if (scheme?.toLowerCase() !== 'bearer' || !token) {
        throw new UnauthorizedException(
          'The Authorization header must use the Bearer scheme.',
        );
      }

      const session = await this.authService.resolveSession(token);
      identity = session.user;
      request.astraSessionUeid = session.sessionUeid;
    } else {
      if (!this.authService.allowHeaderIdentity) {
        throw new UnauthorizedException(
          'A bearer session token is required for this operation.',
        );
      }

      const identityUeid = request.header('x-astra-user-ueid')?.trim();

      if (!identityUeid) {
        throw new UnauthorizedException(
          'An ASTRA identity is required for this operation.',
        );
      }

      identity =
        await this.identityService.resolveActiveIdentity(identityUeid);
    }

    request.astraIdentity = identity;
    this.requestContext.setActor(identity.ueid);

    return true;
  }
}
