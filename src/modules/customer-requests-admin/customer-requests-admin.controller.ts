import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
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
    if (status && !allowedStatuses.includes(status)) throw new BadRequestException('Statut de demande invalide.');
    if (type && !allowedTypes.includes(type)) throw new BadRequestException('Type de demande invalide.');
    return this.requests.list(status, type);
  }
}
