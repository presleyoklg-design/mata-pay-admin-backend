import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../audit/audit.service';
import { AccessControlService } from './access-control.service';
import { AdminPermissionGuard } from './admin-permission.guard';
import { ADMIN_REQUIRED_PERMISSIONS } from './require-admin-permissions.decorator';

describe('AdminPermissionGuard', () => {
  const required = ['admin.accounts.read'];
  let reflector: { getAllAndOverride: jest.Mock };
  let audit: jest.Mocked<Pick<AuditService, 'record'>>;
  let guard: AdminPermissionGuard;

  const makeContext = (request: unknown): ExecutionContext =>
    ({
      getHandler: () => Object.assign(() => undefined, { name: 'getAccounts' }),
      getClass: () => Object.assign(class AdminAccountsController {}, { name: 'AdminAccountsController' }),
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(required),
    };
    audit = { record: jest.fn().mockResolvedValue({} as never) };
    guard = new AdminPermissionGuard(
      reflector as unknown as Reflector,
      new AccessControlService(),
      audit as unknown as AuditService,
    );
  });

  it('checks declared route permissions against the server principal', async () => {
    const context = makeContext({
      adminPrincipal: {
        accountId: 'admin-1',
        status: 'ACTIVE',
        permissions: ['admin.accounts.read'],
      },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      ADMIN_REQUIRED_PERMISSIONS,
      [context.getHandler(), context.getClass()],
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('denies and audits when no authenticated principal is attached', async () => {
    await expect(guard.canActivate(makeContext({}))).resolves.toBe(false);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorAccountId: 'SYSTEM',
        actorType: 'SYSTEM',
        action: 'ADMIN_ACCESS_DENIED',
        outcome: 'DENIED',
      }),
    );
  });

  it.each(['PENDING', 'SUSPENDED', 'DISABLED'] as const)(
    'denies and audits a %s principal',
    async (status) => {
      await expect(
        guard.canActivate(
          makeContext({
            adminPrincipal: {
              accountId: 'admin-1',
              status,
              permissions: required,
            },
          }),
        ),
      ).resolves.toBe(false);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorAccountId: 'admin-1',
          action: 'ADMIN_ACCESS_DENIED',
          outcome: 'DENIED',
        }),
      );
    },
  );

  it.each(['SA', 'DG', 'ADM', 'RS', 'AG', 'CI', 'SEC', 'AC'] as const)(
    'keeps the %s profile denied by default until explicit grants are approved',
    async (roleCode) => {
      await expect(
        guard.canActivate(
          makeContext({
            adminPrincipal: {
              accountId: 'admin-' + roleCode.toLowerCase(),
              status: 'ACTIVE',
              roleCodes: [roleCode],
              permissions: [],
            },
          }),
        ),
      ).resolves.toBe(false);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ADMIN_ACCESS_DENIED',
          outcome: 'DENIED',
        }),
      );
    },
  );

  it('denies and audits when the exact permission is missing', async () => {
    await expect(
      guard.canActivate(
        makeContext({
          adminPrincipal: {
            accountId: 'admin-1',
            status: 'ACTIVE',
            permissions: ['admin.accounts.update'],
          },
        }),
      ),
    ).resolves.toBe(false);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorAccountId: 'admin-1',
        action: 'ADMIN_ACCESS_DENIED',
        outcome: 'DENIED',
      }),
    );
  });

  it('denies and audits malformed or empty permission requirements', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce([]);
    await expect(
      guard.canActivate(makeContext({ adminPrincipal: {} })),
    ).resolves.toBe(false);

    reflector.getAllAndOverride.mockReturnValueOnce(['  ']);
    await expect(
      guard.canActivate(makeContext({ adminPrincipal: {} })),
    ).resolves.toBe(false);

    expect(audit.record).toHaveBeenCalledTimes(2);
  });

  it('allows routes without permission metadata to continue to other guards', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(undefined);
    await expect(guard.canActivate(makeContext({}))).resolves.toBe(true);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('fails closed if a permission denial cannot be written to the audit chain', async () => {
    audit.record.mockRejectedValueOnce(new Error('audit unavailable'));
    await expect(guard.canActivate(makeContext({}))).rejects.toThrow(
      'audit unavailable',
    );
  });
});
