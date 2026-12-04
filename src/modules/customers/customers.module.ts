import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AdminAccountsModule } from '../admin-accounts/admin-accounts.module';
import { SmsModule } from '../sms/sms.module';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [PrismaModule, AuditModule, AdminAccountsModule, SmsModule],
  controllers: [CustomersController],
  providers: [CustomersService, CustomerAuthGuard],
  exports: [CustomersService],
})
export class CustomersModule {}
