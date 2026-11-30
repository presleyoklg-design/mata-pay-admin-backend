import { Injectable } from '@nestjs/common';
import { Prisma, AuditActorType as PrismaAuditActorType, AuditOutcome as PrismaAuditOutcome } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditEvent } from './audit-event';
import { AuditEventStore } from './audit-event.store';

@Injectable()
export class PrismaAuditEventStore implements AuditEventStore {
  constructor(private readonly prisma: PrismaService) {}

  async getHeadHash(transaction?: Prisma.TransactionClient): Promise<string | null> {
    const client = transaction ?? this.prisma;
    const head = await client.auditChainHead.findUnique({
      where: { id: 'global' },
      select: { eventHash: true },
    });
    return head?.eventHash ?? null;
  }

  async appendIfHeadMatches(
    event: AuditEvent,
    expectedPreviousHash: string | null,
    transaction?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const append = async (client: Prisma.TransactionClient): Promise<boolean> => {
          const currentHead = await client.auditChainHead.findUnique({
            where: { id: 'global' },
            select: { eventHash: true },
          });

          if ((currentHead?.eventHash ?? null) !== expectedPreviousHash) {
            return false;
          }

          await client.auditEvent.create({
            data: {
              eventId: event.eventId,
              occurredAt: new Date(event.occurredAt),
              actorAccountId: event.actorAccountId,
              actorType: event.actorType as PrismaAuditActorType,
              action: event.action,
              targetAccountId: event.targetAccountId,
              scope: event.scope,
              requestId: event.requestId,
              reason: event.reason,
              outcome: event.outcome as PrismaAuditOutcome,
              previousEventHash: event.previousEventHash,
              eventHash: event.eventHash,
            },
          });

          await client.auditChainHead.upsert({
            where: { id: 'global' },
            create: { id: 'global', eventHash: event.eventHash },
            update: { eventHash: event.eventHash },
          });

          return true;
    };

    try {
      if (transaction) return await append(transaction);
      return await this.prisma.$transaction(
        (tx) => append(tx),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2034'
      ) {
        return false;
      }
      throw error;
    }
  }
}
