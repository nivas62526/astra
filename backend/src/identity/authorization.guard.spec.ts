import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthorizationGuard } from './authorization.guard';

describe('AuthorizationGuard', () => {
  let guard: AuthorizationGuard;
  let reflector: any;
  let identityService: any;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    };

    identityService = {
      hasPermissions: jest.fn(),
    };

    guard = new AuthorizationGuard(reflector, identityService);
  });

  const createContext = (request: any): ExecutionContext =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as unknown as ExecutionContext;

  it('allows endpoints without required permissions', () => {
    reflector.getAllAndOverride.mockReturnValue([]);

    const request = {};

    expect(guard.canActivate(createContext(request))).toBe(true);
    expect(identityService.hasPermissions).not.toHaveBeenCalled();
  });

  it('requires an ASTRA identity when permissions are declared', () => {
    reflector.getAllAndOverride.mockReturnValue([
      { resource: 'conversation', action: 'READ' },
    ]);

    expect(() =>
      guard.canActivate(createContext({})),
    ).toThrow(UnauthorizedException);

    expect(identityService.hasPermissions).not.toHaveBeenCalled();
  });

  it('allows an identity with the required permissions', () => {
    const identity = {
      ueid: 'USR-001',
      username: 'astra',
      displayName: 'ASTRA',
      permissions: ['conversation:READ'],
    };

    const requirements = [
      { resource: 'conversation', action: 'READ' },
    ];

    reflector.getAllAndOverride.mockReturnValue(requirements);
    identityService.hasPermissions.mockReturnValue(true);

    const request = {
      astraIdentity: identity,
    };

    expect(guard.canActivate(createContext(request))).toBe(true);

    expect(identityService.hasPermissions).toHaveBeenCalledWith(
      identity,
      requirements,
    );
  });

  it('rejects an identity without the required permissions', () => {
    const identity = {
      ueid: 'USR-001',
      username: 'astra',
      displayName: 'ASTRA',
      permissions: ['conversation:READ'],
    };

    const requirements = [
      { resource: 'conversation', action: 'WRITE' },
    ];

    reflector.getAllAndOverride.mockReturnValue(requirements);
    identityService.hasPermissions.mockReturnValue(false);

    expect(() =>
      guard.canActivate(
        createContext({
          astraIdentity: identity,
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('checks permissions declared at handler or class metadata', () => {
    const requirements = [
      { resource: 'market', action: 'READ' },
    ];

    reflector.getAllAndOverride.mockReturnValue(requirements);
    identityService.hasPermissions.mockReturnValue(true);

    const context = createContext({
      astraIdentity: {
        ueid: 'USR-001',
        username: 'astra',
        displayName: 'ASTRA',
        permissions: ['market:READ'],
      },
    });

    guard.canActivate(context);

    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      'astra:required-permissions',
      expect.any(Array),
    );
  });
});
