import { AdminAccessControlController } from './admin-access-control.controller';
import { ADMIN_PERMISSION_CATALOG } from './admin-permission.catalog';
import { ADMIN_ROLE_CATALOG } from './admin-role.catalog';

describe('AdminAccessControlController', () => {
  const controller = new AdminAccessControlController();

  it('returns the eight documented administrative role profiles', () => {
    expect(controller.getRoles()).toBe(ADMIN_ROLE_CATALOG);
    expect(controller.getRoles()).toHaveLength(8);
  });

  it('returns the atomic permission vocabulary without granting it', () => {
    expect(controller.getPermissions()).toBe(ADMIN_PERMISSION_CATALOG);
    expect(controller.getPermissions().length).toBeGreaterThan(0);
  });
});
