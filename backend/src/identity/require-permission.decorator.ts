import { SetMetadata } from '@nestjs/common';
import { AuthorizationAction, RequiredPermission } from './identity.types';

export const REQUIRED_PERMISSIONS = 'astra:required-permissions';

export const RequirePermission = (
  resource: string,
  action: AuthorizationAction,
) =>
  SetMetadata(REQUIRED_PERMISSIONS, [
    { resource, action },
  ] satisfies RequiredPermission[]);
