import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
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
