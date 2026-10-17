import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { IdentityRequest } from '../identity.guard';

/**
 * @RequestActor() — extracts the authenticated actor's ueid from the request.
 *
 * The value is set by IdentityGuard after validating the x-astra-user-ueid header.
 * Throws UnauthorizedException if no identity is present on the request.
 */
export const RequestActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<IdentityRequest>();
    const ueid = request.astraIdentity?.ueid;
    if (!ueid) {
      throw new UnauthorizedException('No authenticated actor on this request. Ensure the identity guard is active.');
    }
    return ueid;
  },
);
