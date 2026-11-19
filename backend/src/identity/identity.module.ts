import { Global, Module } from '@nestjs/common';
import { AuthorizationGuard } from './authorization.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { IdentityGuard } from './identity.guard';
import { IdentityService } from './identity.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [IdentityService, AuthService, IdentityGuard, AuthorizationGuard],
  exports: [IdentityService, AuthService, IdentityGuard, AuthorizationGuard],
})
export class IdentityModule {}
