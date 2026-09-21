import { Global, Module } from '@nestjs/common';
import { AuthorizationGuard } from './authorization.guard';
import { IdentityGuard } from './identity.guard';
import { IdentityService } from './identity.service';

@Global()
@Module({
  providers: [IdentityService, IdentityGuard, AuthorizationGuard],
  exports: [IdentityService, IdentityGuard, AuthorizationGuard],
})
export class IdentityModule {}
