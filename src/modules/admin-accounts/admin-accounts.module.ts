import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminAccountLifecycleController } from './admin-account-lifecycle.controller';
import { AdminAccountLifecycleService } from './admin-account-lifecycle.service';
import { AdminInvitationsController } from './admin-invitations.controller';
import { AdminInvitationsService } from './admin-invitations.service';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';
import { BrevoEmailService } from './brevo-email.service';
import { EmailVerificationService } from './email-verification.service';

@Module({
  imports: [PrismaModule, AuditModule, AuthModule],
  controllers: [AdminAccountsController, AdminAccountLifecycleController, AdminInvitationsController],
  providers: [AdminAccountsService, AdminAccountLifecycleService, AdminInvitationsService, BrevoEmailService, EmailVerificationService],
  exports: [AdminAccountsService, AdminAccountLifecycleService, AdminInvitationsService, EmailVerificationService, BrevoEmailService],
})
export class AdminAccountsModule {}
