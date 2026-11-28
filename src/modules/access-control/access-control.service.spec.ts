import { AccessControlService } from './access-control.service';

describe('AccessControlService', () => {
  let service: AccessControlService;

  beforeEach(() => {
    service = new AccessControlService();
  });

  it('allows an active account with the exact required permission', () => {
    expect(
      service.hasPermission('ACTIVE', ['users.read'], 'users.read'),
    ).toBe(true);
  });

  it.each(['PENDING', 'SUSPENDED', 'DISABLED'] as const)(
    'denies a %s account even when it has the permission',
    (status) => {
      expect(
        service.hasPermission(status, ['users.read'], 'users.read'),
      ).toBe(false);
    },
  );

  it('denies access when the permission is missing', () => {
    expect(
      service.hasPermission('ACTIVE', ['users.read'], 'users.delete'),
    ).toBe(false);
  });

  it('denies an empty permission requirement', () => {
    expect(service.hasPermission('ACTIVE', ['users.read'], '  ')).toBe(false);
  });

  it('requires every permission for an all-permissions check', () => {
    expect(
      service.hasAllPermissions(
        'ACTIVE',
        ['users.read', 'users.update'],
        ['users.read', 'users.update'],
      ),
    ).toBe(true);

    expect(
      service.hasAllPermissions(
        'ACTIVE',
        ['users.read'],
        ['users.read', 'users.update'],
      ),
    ).toBe(false);
  });

  it('denies empty any/all permission requirements by default', () => {
    expect(service.hasAnyPermission('ACTIVE', ['users.read'], [])).toBe(false);
    expect(service.hasAllPermissions('ACTIVE', ['users.read'], [])).toBe(false);
  });
});
