import { Controller, Get } from '@nestjs/common';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { CustomersService } from './customers.service';

@Controller('admin/customers')
export class AdminCustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get('summary')
  @RequireAdminPermissions('admin.statistics.read')
  getSummary() {
    return this.customers.getAdminSummary();
  }
}
