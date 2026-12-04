import { Controller, Get, Req, UnauthorizedException } from '@nestjs/common';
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

  @Get('status')
  @RequireAdminPermissions('admin.sms.dashboard.read')
  async status(@Req() request: AdminAuthenticatedRequest) {
    const principal = request.adminPrincipal;
    if (!principal) throw new UnauthorizedException('Session administrateur requise.');
    const status = this.sms.getStatus();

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
}
