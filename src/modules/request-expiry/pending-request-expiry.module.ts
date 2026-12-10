import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { PendingRequestExpiryService } from './pending-request-expiry.service';

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [PendingRequestExpiryService],
})
export class PendingRequestExpiryModule {}
