import { Controller, Get, Query } from '@nestjs/common';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { CustomerRequestsAdminService } from './customer-requests-admin.service';

@Controller('admin/customer-requests')
export class CustomerRequestsAdminController {
  constructor(private readonly requests: CustomerRequestsAdminService) {}

  @Get()
  @RequireAdminPermissions('admin.customer-cases.read')
  list(
    @Query('status') status?: string,
    @Query('type') type?: string,
  ) {
    const allowedStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];
    const allowedTypes = ['SAVINGS_DEPOSIT', 'MONTHLY_WITHDRAWAL'];
    if (status && !allowedStatuses.includes(status)) return [];
    if (type && !allowedTypes.includes(type)) return [];
    return this.requests.list(status, type);
  }
}
