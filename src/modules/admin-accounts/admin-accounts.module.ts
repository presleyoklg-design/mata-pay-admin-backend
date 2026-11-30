import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminAccountLifecycleController } from './admin-account-lifecycle.controller';
import { AdminAccountLifecycleService } from './admin-account-lifecycle.service';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [AdminAccountsController, AdminAccountLifecycleController],
  providers: [AdminAccountsService, AdminAccountLifecycleService],
  exports: [AdminAccountsService, AdminAccountLifecycleService],
})
export class AdminAccountsModule {}
