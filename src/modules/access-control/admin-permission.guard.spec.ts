import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessControlService } from './access-control.service';
import { AdminPermissionGuard } from './admin-permission.guard';
import { ADMIN_REQUIRED_PERMISSIONS } from './require-admin-permissions.decorator';

describe('AdminPermissionGuard', () => {
  const required = ['admin.accounts.read'];
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: AdminPermissionGuard;

  const makeContext = (request: unknown): ExecutionContext =>
    ({
      getHandler: () => 'handler',
      getClass: () => 'controller',
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(required),
    };
    guard = new AdminPermissionGuard(
      reflector as unknown as Reflector,
      new AccessControlService(),
    );
  });

  it('checks declared route permissions against the server principal', () => {
    const context = makeContext({
      adminPrincipal: {
        accountId: 'admin-1',
        status: 'ACTIVE',
        permissions: ['admin.accounts.read'],
      },
    });

    expect(guard.canActivate(context)).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      ADMIN_REQUIRED_PERMISSIONS,
      ['handler', 'controller'],
    );
  });

  it('denies when no authenticated principal is attached', () => {
    expect(guard.canActivate(makeContext({}))).toBe(false);
  });

  it.each(['PENDING', 'SUSPENDED', 'DISABLED'] as const)(
    'denies a %s principal',
    (status) => {
      expect(
        guard.canActivate(
          makeContext({
            adminPrincipal: {
              accountId: 'admin-1',
              status,
              permissions: required,
            },
          }),
        ),
      ).toBe(false);
    },
  );

  it('denies when the exact permission is missing', () => {
    expect(
      guard.canActivate(
        makeContext({
          adminPrincipal: {
            accountId: 'admin-1',
            status: 'ACTIVE',
            permissions: ['admin.accounts.update'],
          },
        }),
      ),
    ).toBe(false);
  });

  it('denies malformed or empty permission requirements', () => {
    reflector.getAllAndOverride.mockReturnValueOnce([]);
    expect(guard.canActivate(makeContext({ adminPrincipal: {} }))).toBe(false);

    reflector.getAllAndOverride.mockReturnValueOnce(['  ']);
    expect(guard.canActivate(makeContext({ adminPrincipal: {} }))).toBe(false);
  });

  it('allows routes without permission metadata to continue to other guards', () => {
    reflector.getAllAndOverride.mockReturnValueOnce(undefined);
    expect(guard.canActivate(makeContext({}))).toBe(true);
  });
});
