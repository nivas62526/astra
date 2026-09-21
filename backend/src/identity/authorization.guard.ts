import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IdentityService } from './identity.service';
import { IdentityRequest } from './identity.guard';
import { REQUIRED_PERMISSIONS } from './require-permission.decorator';
import { RequiredPermission } from './identity.types';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly identityService: IdentityService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const requirements = this.reflector.getAllAndOverride<RequiredPermission[]>(
      REQUIRED_PERMISSIONS,
      [context.getHandler(), context.getClass()],
    );

    if (!requirements?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<IdentityRequest>();

    if (!request.astraIdentity) {
      throw new UnauthorizedException(
        'An ASTRA identity is required for this operation.',
      );
    }

    if (
      !this.identityService.hasPermissions(request.astraIdentity, requirements)
    ) {
      throw new ForbiddenException(
        'The current identity lacks the required permission.',
      );
    }

    return true;
  }
}
