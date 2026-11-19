import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { RequestContextService } from '../common/request-context/request-context.service';
import { IdentityService } from './identity.service';
import { IdentityGuard, IdentityRequest } from './identity.guard';

describe('IdentityGuard', () => {
  let guard: IdentityGuard;
  let identityService: any;
  let authService: any;
  let requestContext: any;
  let reflector: any;

  beforeEach(() => {
    identityService = {
      resolveActiveIdentity: jest.fn(),
    };

    authService = {
      allowHeaderIdentity: true,
      resolveSession: jest.fn(),
    };

    requestContext = {
      setActor: jest.fn(),
    };

    reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    };

    guard = new IdentityGuard(
      identityService,
      authService,
      requestContext,
      reflector,
    );
  });

  const createContext = (
    request: Partial<IdentityRequest>,
    type: string = 'http',
  ): ExecutionContext =>
    ({
      getType: () => type,
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => undefined,
      getClass: () => undefined,
    }) as unknown as ExecutionContext;

  it('allows an explicitly public route without an identity header', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    const request = {
      header: jest.fn().mockReturnValue(undefined),
    } as unknown as IdentityRequest;

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);

    expect(identityService.resolveActiveIdentity).not.toHaveBeenCalled();
    expect(requestContext.setActor).not.toHaveBeenCalled();
  });

  it('denies a protected route when the identity header is missing', async () => {
    const request = {
      header: jest.fn().mockReturnValue(undefined),
    } as unknown as IdentityRequest;

    await expect(guard.canActivate(createContext(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(identityService.resolveActiveIdentity).not.toHaveBeenCalled();
  });

  it('does not read HTTP headers from a non-HTTP context', async () => {
    const request = {} as IdentityRequest;

    await expect(
      guard.canActivate(createContext(request, 'ws')),
    ).resolves.toBe(true);

    expect(identityService.resolveActiveIdentity).not.toHaveBeenCalled();
  });

  it('resolves and attaches an active identity', async () => {
    const identity = {
      ueid: 'USR-001',
      username: 'astra',
      displayName: 'ASTRA User',
      permissions: ['conversation:READ'],
    };

    const request = {
      header: jest.fn((name: string) =>
        name === 'x-astra-user-ueid' ? '  USR-001  ' : undefined,
      ),
    } as unknown as IdentityRequest;

    identityService.resolveActiveIdentity.mockResolvedValue(identity);

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);

    expect(identityService.resolveActiveIdentity).toHaveBeenCalledWith(
      'USR-001',
    );
    expect(request.astraIdentity).toEqual(identity);
    expect(requestContext.setActor).toHaveBeenCalledWith('USR-001');
  });

  it('propagates identity resolution failures', async () => {
    const request = {
      header: jest.fn((name: string) =>
        name === 'x-astra-user-ueid' ? 'USR-404' : undefined,
      ),
    } as unknown as IdentityRequest;

    const error = new Error('Invalid identity');
    identityService.resolveActiveIdentity.mockRejectedValue(error);

    await expect(
      guard.canActivate(createContext(request)),
    ).rejects.toThrow('Invalid identity');
  });

  it('prefers a bearer session token over the development header', async () => {
    const identity = {
      ueid: 'USR-001',
      username: 'astra',
      displayName: 'ASTRA User',
      permissions: [],
    };
    authService.resolveSession.mockResolvedValue({
      sessionUeid: 'SES-001',
      expiresAt: new Date(Date.now() + 60_000),
      user: identity,
    });
    const request = {
      header: jest.fn((name: string) =>
        name === 'authorization'
          ? 'Bearer ast_test-token'
          : name === 'x-astra-user-ueid'
            ? 'USR-IGNORED'
            : undefined,
      ),
    } as unknown as IdentityRequest;

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);

    expect(authService.resolveSession).toHaveBeenCalledWith('ast_test-token');
    expect(identityService.resolveActiveIdentity).not.toHaveBeenCalled();
    expect(request.astraSessionUeid).toBe('SES-001');
    expect(request.astraIdentity).toEqual(identity);
  });

  it('rejects the development header when it is disabled', async () => {
    authService.allowHeaderIdentity = false;
    const request = {
      header: jest.fn((name: string) =>
        name === 'x-astra-user-ueid' ? 'USR-001' : undefined,
      ),
    } as unknown as IdentityRequest;

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      'bearer session token is required',
    );
  });
});
