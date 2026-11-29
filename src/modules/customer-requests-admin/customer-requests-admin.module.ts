import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { CustomerRequestsAdminController } from './customer-requests-admin.controller';
import { CustomerRequestsAdminService } from './customer-requests-admin.service';

@Module({
  imports: [PrismaModule],
  controllers: [CustomerRequestsAdminController],
  providers: [CustomerRequestsAdminService],
})
export class CustomerRequestsAdminModule {}
