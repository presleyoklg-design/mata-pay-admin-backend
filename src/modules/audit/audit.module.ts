import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AUDIT_EVENT_STORE } from './audit-event.store';
import { AuditService } from './audit.service';
import { PrismaAuditEventStore } from './prisma-audit-event.store';

/**
 * Active PostgreSQL-backed audit module. Its consumers require the reviewed
 * audit migrations to be applied and DATABASE_URL to target the intended DB.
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
