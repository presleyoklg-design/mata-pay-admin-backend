import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AUDIT_EVENT_STORE } from './audit-event.store';
import { AuditService } from './audit.service';
import { PrismaAuditEventStore } from './prisma-audit-event.store';

/**
 * Prepared audit module. Import into AppModule only when PostgreSQL is
 * configured and the reviewed migration has been applied.
 */
@Module({
  imports: [PrismaModule],
  providers: [
    AuditService,
    PrismaAuditEventStore,
    {
      provide: AUDIT_EVENT_STORE,
      useExisting: PrismaAuditEventStore,
    },
  ],
  exports: [AuditService],
})
export class AuditModule {}
