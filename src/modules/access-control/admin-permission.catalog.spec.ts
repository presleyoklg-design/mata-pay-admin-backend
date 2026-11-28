import {
  ADMIN_PERMISSION_CATALOG,
  findAdminPermission,
} from './admin-permission.catalog';

describe('candidate administrative permission catalogue', () => {
  it('contains unique, non-empty atomic permission codes', () => {
    const codes = ADMIN_PERMISSION_CATALOG.map(
      (permission) => permission.code,
    );

    expect(codes.length).toBeGreaterThan(0);
    expect(codes.every((code) => code.trim().length > 0)).toBe(true);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('allows lookup of a known permission and rejects unknown codes', () => {
    expect(findAdminPermission('admin.accounts.read')?.readOnly).toBe(true);
    expect(findAdminPermission('admin.root.access')).toBeUndefined();
  });

  it('marks role and permission assignment as critical and approval-gated', () => {
    const roleAssignment = findAdminPermission('admin.roles.assign');
    const permissionAssignment = findAdminPermission(
      'admin.permissions.assign',
    );

    expect(roleAssignment?.risk).toBe('CRITICAL');
    expect(roleAssignment?.requiresApproval).toBe(true);
    expect(permissionAssignment?.risk).toBe('CRITICAL');
    expect(permissionAssignment?.requiresApproval).toBe(true);
  });

  it('keeps audit evidence read-only', () => {
    const auditRead = findAdminPermission('admin.audit.read');

    expect(auditRead?.readOnly).toBe(true);
    expect(
      ADMIN_PERMISSION_CATALOG.some((permission) =>
        permission.code.startsWith('admin.audit.') && !permission.readOnly,
      ),
    ).toBe(false);
  });

  it('requires explicit case scope for sensitive individual records', () => {
    expect(
      findAdminPermission('admin.accounts.read_case')?.scope,
    ).toBe('AUTHORIZED_CASE');
    expect(
      findAdminPermission('admin.customer-cases.read')?.scope,
    ).toBe('AUTHORIZED_CASE');
  });

  it('does not grant any permission to an administrative role', () => {
    // This file defines permission vocabulary only; role grants are deliberately absent.
    expect(
      ADMIN_PERMISSION_CATALOG.every(
        (permission) => !('roles' in permission),
      ),
    ).toBe(true);
  });
});
