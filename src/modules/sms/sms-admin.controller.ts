import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { AuditService } from '../audit/audit.service';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { SmsAdminService } from './sms-admin.service';

@Controller('admin/sms')
export class SmsAdminController {
  constructor(
    private readonly sms: SmsAdminService,
    private readonly audit: AuditService,
  ) {}

  private principal(request: AdminAuthenticatedRequest) {
    const principal = request.adminPrincipal;
    if (!principal) throw new UnauthorizedException('Session administrateur requise.');
    return principal;
  }

  @Get('status')
  @RequireAdminPermissions('admin.sms.dashboard.read')
  async status(@Req() request: AdminAuthenticatedRequest) {
    const principal = this.principal(request);
    const status = await this.sms.getStatus();
    await this.audit.record({
      actorAccountId: principal.accountId,
      actorType: 'HUMAN',
      action: 'ADMIN_SMS_STATUS_VIEWED',
      targetAccountId: 'SYSTEM',
      scope: 'admin.sms.status',
      requestId: randomUUID(),
      reason: 'Consultation du statut opérationnel SMS.',
      outcome: 'SUCCESS',
    });
    return status;
  }

  @Get('events')
  @RequireAdminPermissions('admin.sms.events.read')
  async events(
    @Req() request: AdminAuthenticatedRequest,
    @Query('limit') limit?: string,
  ) {
    this.principal(request);
    const parsed = limit === undefined ? 50 : Number(limit);
    return this.sms.listEvents(Number.isInteger(parsed) ? parsed : 50);
  }

  @Get('alerts')
  @RequireAdminPermissions('admin.sms.dashboard.read')
  async alerts(@Req() request: AdminAuthenticatedRequest) {
    this.principal(request);
    return this.sms.listAlerts();
  }

  @Patch('alerts/:id/acknowledge')
  @RequireAdminPermissions('admin.sms.alerts.manage')
  async acknowledgeAlert(
    @Req() request: AdminAuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const principal = this.principal(request);
    const result = await this.sms.acknowledgeAlert(id, principal.accountId);
    await this.audit.record({
      actorAccountId: principal.accountId,
      actorType: 'HUMAN',
      action: 'ADMIN_SMS_ALERT_ACKNOWLEDGED',
      targetAccountId: 'SYSTEM',
      scope: 'admin.sms.alerts',
      requestId: randomUUID(),
      reason: 'Accusé de prise en compte d’une alerte SMS.',
      outcome: 'SUCCESS',
    });
    return result;
  }
}
