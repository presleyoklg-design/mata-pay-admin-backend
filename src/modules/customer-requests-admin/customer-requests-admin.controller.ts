import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { AssignCustomerCaseDto } from './assign-customer-case.dto';
import { CustomerRequestDecisionDto } from './customer-request-decision.dto';
import { CustomerRequestsAdminService } from './customer-requests-admin.service';

@Controller('admin/customer-requests')
export class CustomerRequestsAdminController {
  constructor(private readonly requests: CustomerRequestsAdminService) {}

  @Get()
  @RequireAdminPermissions('admin.customer-cases.read')
  list(@Req() request: AdminAuthenticatedRequest, @Query('status') status?: string, @Query('type') type?: string) {
    const adminId = request.adminPrincipal?.accountId;
    if (!adminId) throw new BadRequestException('Identité administrateur authentifiée manquante.');
    const allowedStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];
    const allowedTypes = ['SAVINGS_DEPOSIT', 'MONTHLY_WITHDRAWAL'];
    if (status && !allowedStatuses.includes(status)) throw new BadRequestException('Statut de demande invalide.');
    if (type && !allowedTypes.includes(type)) throw new BadRequestException('Type de demande invalide.');
    return this.requests.list(adminId, status, type);
  }

  @Post(':requestId/assignment')
  @RequireAdminPermissions('admin.customer-cases.assign')
  assign(@Param('requestId') requestId: string, @Body() body: AssignCustomerCaseDto, @Req() request: AdminAuthenticatedRequest) {
    const adminId = request.adminPrincipal?.accountId;
    if (!adminId) throw new BadRequestException('Identité administrateur authentifiée manquante.');
    return this.requests.assign(requestId, adminId, body.assignedAdminId, body.reason, body.expiresAt);
  }

  @Post(':requestId/decision')
  @RequireAdminPermissions('admin.customer-cases.decide')
  decide(@Param('requestId') requestId: string, @Body() body: CustomerRequestDecisionDto, @Req() request: AdminAuthenticatedRequest) {
    const adminId = request.adminPrincipal?.accountId;
    if (!adminId) throw new BadRequestException('Identité administrateur authentifiée manquante.');
    return this.requests.decide(requestId, adminId, body.decision, body.reason);
  }
}
