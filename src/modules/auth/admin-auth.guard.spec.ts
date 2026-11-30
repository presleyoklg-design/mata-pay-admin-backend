import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminAuthGuard } from './admin-auth.guard';
import { AuthService } from './auth.service';

describe('AdminAuthGuard', () => {
  let reflector: jest.Mocked<Pick<Reflector, 'getAllAndOverride'>>;
  let authService: jest.Mocked<Pick<AuthService, 'authenticateToken'>>;
  let guard: AdminAuthGuard;

  const makeContext = (authorization?: string) => {
    const request: { headers: { authorization?: string }; adminPrincipal?: unknown } = {
      headers: { authorization },
    };
    const context = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    authService = { authenticateToken: jest.fn() };
    guard = new AdminAuthGuard(
      reflector as unknown as Reflector,
      authService as unknown as AuthService,
    );
  });

  it('allows only routes explicitly marked public', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    const { context } = makeContext();
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(authService.authenticateToken).not.toHaveBeenCalled();
  });

  it('rejects protected routes without a bearer token', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    const { context } = makeContext();
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects invalid or expired sessions', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    authService.authenticateToken.mockResolvedValue(null);
    const { context } = makeContext('Bearer ' + 'a'.repeat(43));
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('blocks non-enrolled accounts when MFA is mandatory', async () => {
    const previous = process.env.MFA_REQUIRED;
    process.env.MFA_REQUIRED = 'true';
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    authService.authenticateToken.mockResolvedValue({
      accountId: 'account-1',
      status: 'ACTIVE',
      permissions: [],
      roleCodes: ['AG'],
      sessionId: 'session-1',
      mfaEnabledAt: null,
    });
    const { context } = makeContext('Bearer ' + 'c'.repeat(43));
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
    if (previous === undefined) delete process.env.MFA_REQUIRED;
    else process.env.MFA_REQUIRED = previous;
  });

  it('allows an authenticated account to complete MFA enrollment when MFA is mandatory', async () => {
    const previous = process.env.MFA_REQUIRED;
    process.env.MFA_REQUIRED = 'true';
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const principal = {
      accountId: 'account-1',
      status: 'ACTIVE' as const,
      permissions: [],
      roleCodes: ['AG'],
      sessionId: 'session-1',
      mfaEnabledAt: null,
    };
    authService.authenticateToken.mockResolvedValue(principal);
    const { context, request } = makeContext('Bearer ' + 'd'.repeat(43));
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.adminPrincipal).toEqual(principal);
    if (previous === undefined) delete process.env.MFA_REQUIRED;
    else process.env.MFA_REQUIRED = previous;
  });

  it('attaches the principal returned by the database-backed auth service', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    const principal = {
      accountId: 'account-1',
      status: 'ACTIVE' as const,
      permissions: ['admin.roles.read'],
      roleCodes: ['ADM'],
      sessionId: 'session-1',
    };
    authService.authenticateToken.mockResolvedValue(principal);
    const { context, request } = makeContext('Bearer ' + 'b'.repeat(43));

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.adminPrincipal).toEqual(principal);
  });
});
