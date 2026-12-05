import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminAccountsModule } from '../admin-accounts/admin-accounts.module';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomersController } from './customers.controller';
import { AdminCustomersController } from './admin-customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [PrismaModule, AuditModule, AdminAccountsModule],
  controllers: [CustomersController, AdminCustomersController],
  providers: [CustomersService, CustomerAuthGuard],
  exports: [CustomersService],
})
export class CustomersModule {}
