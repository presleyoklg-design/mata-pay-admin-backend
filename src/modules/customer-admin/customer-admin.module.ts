import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { CustomerAdminController } from './customer-admin.controller';
import { CustomerAdminService } from './customer-admin.service';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [CustomerAdminController],
  providers: [CustomerAdminService],
})
export class CustomerAdminModule {}
