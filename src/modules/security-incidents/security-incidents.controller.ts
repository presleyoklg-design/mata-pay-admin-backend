import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { SecurityIncidentStatus } from '@prisma/client';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { CreateSecurityIncidentDto } from './create-security-incident.dto';
import { AssignSecurityIncidentDto } from './assign-security-incident.dto';
import { AssignSecurityIncidentReviewDto } from './assign-security-incident-review.dto';
import { UpdateSecurityIncidentStatusDto } from './update-security-incident-status.dto';
import { CreateSecurityIncidentReviewDto } from './create-security-incident-review.dto';
import { CreateCorrectiveActionDto } from './create-corrective-action.dto';
import { UpdateCorrectiveActionDto } from './update-corrective-action.dto';
import { VerifyCorrectiveActionDto } from './verify-corrective-action.dto';
import { RecordSlaDeliveryResultDto } from './record-sla-delivery-result.dto';
import { SecurityIncidentsService } from './security-incidents.service';

@Controller('admin/security/incidents')
export class SecurityIncidentsController {
  constructor(private readonly incidents: SecurityIncidentsService) {}

  // Every authenticated, active admin profile may report an incident.
  // Deliberately no extra permission is required for this route.
  @Post('sla/process-overdue')
  @RequireAdminPermissions('admin.security.incidents.sla.process')
  processOverdueSla(@Req() request: AdminAuthenticatedRequest) {
    return this.incidents.queueOverdueSlaEvents(request.adminPrincipal!.accountId);
  }


  @Post('sla/deliveries/claim')
  @RequireAdminPermissions('admin.security.incidents.sla.dispatch')
  claimSlaDeliveries(@Req() request: AdminAuthenticatedRequest) {
    return this.incidents.claimSlaDeliveries(request.adminPrincipal!.accountId);
  }

  @Post('sla/deliveries/:deliveryId/result')
  @RequireAdminPermissions('admin.security.incidents.sla.dispatch')
  recordSlaDeliveryResult(
    @Param('deliveryId') deliveryId: string,
    @Body() dto: RecordSlaDeliveryResultDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.incidents.recordSlaDeliveryResult(
      deliveryId, dto, request.adminPrincipal!.accountId,
    );
  }

  @Post('sla/deliveries/:deliveryId/acknowledge')
  @RequireAdminPermissions('admin.security.incidents.sla.acknowledge')
  acknowledgeSlaDelivery(
    @Param('deliveryId') deliveryId: string,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.incidents.acknowledgeSlaDelivery(
      deliveryId, request.adminPrincipal!.accountId,
    );
  }

  @Post()
  report(
    @Body() dto: CreateSecurityIncidentDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.incidents.report(dto, request.adminPrincipal!.accountId);
  }

  @Get()
  @RequireAdminPermissions('admin.security.incidents.read')
  list(
    @Query('status', new ParseEnumPipe(SecurityIncidentStatus, { optional: true })) status: SecurityIncidentStatus | undefined,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    const principal = request.adminPrincipal!;
    return this.incidents.list(status, principal.accountId, principal.permissions);
  }

  @Get(':id')
  @RequireAdminPermissions('admin.security.incidents.read')
  getById(@Param('id') id: string, @Req() request: AdminAuthenticatedRequest) {
    const principal = request.adminPrincipal!;
    return this.incidents.getById(id, principal.accountId, principal.permissions);
  }

  @Patch(':id/assignment')
  @RequireAdminPermissions('admin.security.incidents.assign')
  assign(
    @Param('id') id: string,
    @Body() dto: AssignSecurityIncidentDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    const principal = request.adminPrincipal!;
    return this.incidents.assign(
      id,
      dto.assignedToAccountId,
      principal.accountId,
      principal.permissions,
    );
  }

  @Patch(':id/review-assignment')
  @RequireAdminPermissions('admin.security.incidents.assign_reviewer')
  assignReviewer(
    @Param('id') id: string,
    @Body() dto: AssignSecurityIncidentReviewDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    const principal = request.adminPrincipal!;
    return this.incidents.assignReviewer(
      id,
      dto,
      principal.accountId,
      principal.roleCodes,
      principal.permissions,
    );
  }

  @Patch(':id/status')
  @RequireAdminPermissions('admin.security.incidents.manage')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateSecurityIncidentStatusDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.incidents.updateStatus(
      id,
      dto,
      request.adminPrincipal!.accountId,
    );
  }

  @Post(':id/actions')
  @RequireAdminPermissions('admin.security.incidents.manage')
  createCorrectiveAction(
    @Param('id') id: string,
    @Body() dto: CreateCorrectiveActionDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.incidents.createCorrectiveAction(
      id,
      dto,
      request.adminPrincipal!.accountId,
    );
  }

  @Patch(':id/actions/:actionId')
  @RequireAdminPermissions('admin.security.incidents.manage')
  updateCorrectiveAction(
    @Param('id') id: string,
    @Param('actionId') actionId: string,
    @Body() dto: UpdateCorrectiveActionDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    return this.incidents.updateCorrectiveAction(
      id,
      actionId,
      dto,
      request.adminPrincipal!.accountId,
    );
  }


  @Post(':id/actions/:actionId/verify')
  @RequireAdminPermissions('admin.security.incidents.verify_actions')
  verifyCorrectiveAction(
    @Param('id') id: string,
    @Param('actionId') actionId: string,
    @Body() dto: VerifyCorrectiveActionDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    const principal = request.adminPrincipal!;
    return this.incidents.verifyCorrectiveAction(
      id,
      actionId,
      dto,
      principal.accountId,
      principal.roleCodes,
    );
  }

  @Post(':id/review')
  @RequireAdminPermissions('admin.security.incidents.review')
  createPostIncidentReview(
    @Param('id') id: string,
    @Body() dto: CreateSecurityIncidentReviewDto,
    @Req() request: AdminAuthenticatedRequest,
  ) {
    const principal = request.adminPrincipal!;
    return this.incidents.createPostIncidentReview(
      id,
      dto,
      principal.accountId,
      principal.roleCodes,
    );
  }

}
