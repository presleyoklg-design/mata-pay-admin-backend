import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { AccessControlService } from './access-control.service';
import { AdminAccessControlController } from './admin-access-control.controller';
import { AccessChangeRequestsController } from './access-change-requests.controller';
import { AccessChangeRequestsService } from './access-change-requests.service';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [
    AdminAccessControlController,
    AccessChangeRequestsController,
  ],
  providers: [
    AccessControlService,
    AccessChangeRequestsService,
  ],
  exports: [
    AccessControlService,
    AccessChangeRequestsService,
  ],
})
export class AccessControlModule {}
