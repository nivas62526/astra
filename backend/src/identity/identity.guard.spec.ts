import { ExecutionContext } from '@nestjs/common';
import { RequestContextService } from '../common/request-context/request-context.service';
import { IdentityService } from './identity.service';
import { IdentityGuard, IdentityRequest } from './identity.guard';

describe('IdentityGuard', () => {
  let guard: IdentityGuard;
  let identityService: any;
  let requestContext: any;

  beforeEach(() => {
    identityService = {
      resolveActiveIdentity: jest.fn(),
    };

    requestContext = {
      setActor: jest.fn(),
    };

    guard = new IdentityGuard(identityService, requestContext);
  });

  const createContext = (request: IdentityRequest): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as ExecutionContext;

  it('allows requests without an ASTRA identity header', async () => {
    const request = {
      header: jest.fn().mockReturnValue(undefined),
    } as unknown as IdentityRequest;

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);

    expect(identityService.resolveActiveIdentity).not.toHaveBeenCalled();
    expect(requestContext.setActor).not.toHaveBeenCalled();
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
