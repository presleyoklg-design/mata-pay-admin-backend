import { Controller, Get } from '@nestjs/common';
import {
  ADMIN_PERMISSION_CATALOG,
} from './admin-permission.catalog';
import { ADMIN_ROLE_CATALOG } from './admin-role.catalog';
import { RequireAdminPermissions } from './require-admin-permissions.decorator';

@Controller('admin/access-control')
export class AdminAccessControlController {
  @Get('roles')
  @RequireAdminPermissions('admin.roles.read')
  getRoles() {
    return ADMIN_ROLE_CATALOG;
  }

  @Get('permissions')
  @RequireAdminPermissions('admin.permissions.read')
  getPermissions() {
    return ADMIN_PERMISSION_CATALOG;
  }
}
