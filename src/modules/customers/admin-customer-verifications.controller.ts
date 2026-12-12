import { Controller, Get, Req } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RequireAdminPermissions } from '../access-control/require-admin-permissions.decorator';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { AuditService } from '../audit/audit.service';
import { CustomerEmailOutboxService } from './customer-email-outbox.service';

/**
 * Sensitive one-time verification codes are available only to an active
 * administrator with the dedicated permission. The global authentication
 * and permission guards enforce the trusted server-side principal.
 */
@Controller('admin/customer-verifications')
@RequireAdminPermissions('admin.customer-verifications.read')
export class AdminCustomerVerificationsController {
  constructor(
    private readonly outbox: CustomerEmailOutboxService,
    private readonly audit: AuditService,
  ) {}

  @Get('pending')
  async listPending(@Req() request: AdminAuthenticatedRequest) {
    const actor = request.adminPrincipal!;
    const pending = await this.outbox.listPendingForAdmin();

    // Record every disclosure before returning any code to the administrator.
    for (const item of pending) {
      await this.audit.record({
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_CUSTOMER_VERIFICATION_CODE_VIEWED',
        targetAccountId: item.customerAccountId,
        scope: 'CUSTOMER_IDENTITY',
        requestId: randomUUID(),
        reason: 'Consultation autorisée d’un code de confirmation client en attente.',
        outcome: 'SUCCESS',
      });
    }

    return {
      items: pending.map(({
        verificationId,
        customerAccountId,
        fullName,
        email,
        code,
        expiresAt,
        createdAt,
      }) => ({
        id: customerAccountId,
        verificationId,
        fullName,
        email,
        verificationCode: code,
        codeExpiresAt: expiresAt.toISOString(),
        createdAt: createdAt.toISOString(),
      })),
    };
  }
}
