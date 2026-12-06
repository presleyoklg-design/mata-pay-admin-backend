import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminAccountsModule } from '../admin-accounts/admin-accounts.module';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerEmailOutboxService } from './customer-email-outbox.service';

@Module({
  imports: [PrismaModule, AuditModule, AdminAccountsModule],
  controllers: [CustomersController],
  providers: [CustomersService, CustomerEmailOutboxService, CustomerAuthGuard],
  exports: [CustomersService],
})
export class CustomersModule {}
