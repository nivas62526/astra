import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { RequestContextService } from '../common/request-context/request-context.service';
import { IdentityService } from './identity.service';
import { IdentityGuard, IdentityRequest } from './identity.guard';

describe('IdentityGuard', () => {
  let guard: IdentityGuard;
  let identityService: any;
  let requestContext: any;
  let reflector: any;

  beforeEach(() => {
    identityService = {
      resolveActiveIdentity: jest.fn(),
    };

    requestContext = {
      setActor: jest.fn(),
    };

    reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    };

    guard = new IdentityGuard(identityService, requestContext, reflector);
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
      header: jest.fn().mockReturnValue('  USR-001  '),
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
      header: jest.fn().mockReturnValue('USR-404'),
    } as unknown as IdentityRequest;

    const error = new Error('Invalid identity');
    identityService.resolveActiveIdentity.mockRejectedValue(error);

    await expect(
      guard.canActivate(createContext(request)),
    ).rejects.toThrow('Invalid identity');
  });
});
