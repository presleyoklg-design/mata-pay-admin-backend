import { Controller, Get } from '@nestjs/common';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { SuperAdminService } from './super-admin.service';

@Controller('admin/super-admin')
export class SuperAdminController {
  constructor(private readonly overview: SuperAdminService) {}

  @Get('overview')
  @RequireAdminPermissions('admin.sa.overview.read')
  getOverview() {
    return this.overview.getOverview();
  }
}