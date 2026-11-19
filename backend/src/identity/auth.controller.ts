import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  Version,
} from '@nestjs/common';

import { Public } from './public.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import type { IdentityRequest } from './identity.guard';

function requireBearerToken(authorization?: string): string {
  const [scheme, token] = (authorization ?? '').trim().split(/\s+/, 2);

  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw new UnauthorizedException(
      'A bearer session token is required for this operation.',
    );
  }

  return token;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('sessions')
  @Version('1')
  @HttpCode(201)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.username, dto.password, dto.client);
  }

  @Get('me')
  @Version('1')
  me(@Req() request: IdentityRequest) {
    return request.astraIdentity;
  }

  @Post('sessions/revoke')
  @Version('1')
  @HttpCode(200)
  async revoke(@Headers('authorization') authorization?: string) {
    return this.authService.revokeSession(
      requireBearerToken(authorization),
    );
  }
}
