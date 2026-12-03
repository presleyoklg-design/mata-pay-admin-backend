import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminAccountLifecycleController } from './admin-account-lifecycle.controller';
import { AdminAccountLifecycleService } from './admin-account-lifecycle.service';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';
import { BrevoEmailService } from './brevo-email.service';
import { EmailVerificationService } from './email-verification.service';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [AdminAccountsController, AdminAccountLifecycleController],
  providers: [AdminAccountsService, AdminAccountLifecycleService, BrevoEmailService, EmailVerificationService],
  exports: [AdminAccountsService, AdminAccountLifecycleService, EmailVerificationService, BrevoEmailService],
})
export class AdminAccountsModule {}
