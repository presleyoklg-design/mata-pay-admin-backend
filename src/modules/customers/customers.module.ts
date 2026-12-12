import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminAccountsModule } from '../admin-accounts/admin-accounts.module';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomersController } from './customers.controller';
import { AdminCustomerVerificationsController } from './admin-customer-verifications.controller';
import { CustomersService } from './customers.service';
import { CustomerEmailOutboxService } from './customer-email-outbox.service';
import { SavingsAccountsService } from './savings-accounts.service';

@Module({
  imports: [PrismaModule, AuditModule, AdminAccountsModule],
  controllers: [CustomersController, AdminCustomerVerificationsController],
  providers: [CustomersService, CustomerEmailOutboxService, CustomerAuthGuard, SavingsAccountsService],
  exports: [CustomersService],
})
export class CustomersModule {}
