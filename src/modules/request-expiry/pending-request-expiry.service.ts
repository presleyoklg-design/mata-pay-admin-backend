import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  AccessChangeRequestStatus,
  AdminAccountLifecycleRequestStatus,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';

const EXPIRY_INTERVAL_MS = 60_000;
const EXPIRY_BATCH_SIZE = 100;

@Injectable()
export class PendingRequestExpiryService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PendingRequestExpiryService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.runSafely(), EXPIRY_INTERVAL_MS);
    this.timer.unref?.();
    void this.runSafely();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async expireDueRequests(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let expiredCount = 0;

    try {
      const accessRequests = await this.prisma.accessChangeRequest.findMany({
        where: {
          status: AccessChangeRequestStatus.REQUESTED,
          expiresAt: { lte: now },
        },
        orderBy: { expiresAt: 'asc' },
        take: EXPIRY_BATCH_SIZE,
        select: { id: true, targetAccountId: true, targetRoleId: true },
      });

      for (const request of accessRequests) {
        try {
          const changed = await this.prisma.$transaction(async (tx) => {
            const result = await tx.accessChangeRequest.updateMany({
              where: {
                id: request.id,
                status: AccessChangeRequestStatus.REQUESTED,
                expiresAt: { lte: now },
              },
              data: { status: AccessChangeRequestStatus.EXPIRED },
            });
            if (result.count !== 1) return false;

            await this.audit.recordWithinTransaction(tx, {
              actorAccountId: 'SYSTEM',
              actorType: 'SYSTEM',
              action: 'ADMIN_ACCESS_CHANGE_REQUEST_EXPIRED',
              targetAccountId: request.targetAccountId ?? request.targetRoleId,
              scope: 'ACCESS_CONTROL',
              requestId: randomUUID(),
              reason: 'Expiration automatique après dépassement du délai autorisé.',
              outcome: 'SUCCESS',
            });
            return true;
          }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
          if (changed) expiredCount += 1;
        } catch (error) {
          this.logger.error(
            `Impossible d'expirer la demande d'accès ${request.id}.`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }

      const lifecycleRequests =
        await this.prisma.adminAccountLifecycleRequest.findMany({
          where: {
            status: AdminAccountLifecycleRequestStatus.REQUESTED,
            expiresAt: { lte: now },
          },
          orderBy: { expiresAt: 'asc' },
          take: EXPIRY_BATCH_SIZE,
          select: { id: true, targetAccountId: true },
        });

      for (const request of lifecycleRequests) {
        try {
          const changed = await this.prisma.$transaction(async (tx) => {
            const result = await tx.adminAccountLifecycleRequest.updateMany({
              where: {
                id: request.id,
                status: AdminAccountLifecycleRequestStatus.REQUESTED,
                expiresAt: { lte: now },
              },
              data: { status: AdminAccountLifecycleRequestStatus.EXPIRED },
            });
            if (result.count !== 1) return false;

            await this.audit.recordWithinTransaction(tx, {
              actorAccountId: 'SYSTEM',
              actorType: 'SYSTEM',
              action: 'ADMIN_ACCOUNT_LIFECYCLE_REQUEST_EXPIRED',
              targetAccountId: request.targetAccountId,
              scope: 'ACCOUNT_LIFECYCLE',
              requestId: randomUUID(),
              reason: 'Expiration automatique après dépassement du délai autorisé.',
              outcome: 'SUCCESS',
            });
            return true;
          }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
          if (changed) expiredCount += 1;
        } catch (error) {
          this.logger.error(
            `Impossible d'expirer la demande de cycle de vie ${request.id}.`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }

      return expiredCount;
    } finally {
      this.running = false;
    }
  }

  private async runSafely(): Promise<void> {
    try {
      await this.expireDueRequests();
    } catch (error) {
      this.logger.error(
        'Le traitement périodique des demandes expirées a échoué.',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
