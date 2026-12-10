import { Inject, Injectable, InternalServerErrorException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  AuditActorType,
  AuditEvent,
  AuditOutcome,
  createAuditEvent,
} from './audit-event';
import { AUDIT_EVENT_STORE, AuditEventStore } from './audit-event.store';

export interface RecordAuditInput {
  readonly actorAccountId: string;
  readonly actorType: AuditActorType;
  readonly action: string;
  readonly targetAccountId: string;
  readonly scope: string;
  readonly requestId: string;
  readonly reason: string;
  readonly outcome: AuditOutcome;
}

@Injectable()
export class AuditService {
  constructor(
    @Inject(AUDIT_EVENT_STORE)
    private readonly store: AuditEventStore,
  ) {}

  async recordWithinTransaction(
    transaction: Prisma.TransactionClient,
    input: RecordAuditInput,
  ): Promise<AuditEvent> {
    let previousEventHash: string | null;
    try {
      previousEventHash = await this.store.getHeadHash(transaction);
    } catch {
      throw new InternalServerErrorException('AUDIT_READ_HEAD_FAILED');
    }

    const event = createAuditEvent({
      ...input,
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      previousEventHash,
    });

    let appended: boolean;
    try {
      appended = await this.store.appendIfHeadMatches(event, previousEventHash, transaction);
    } catch {
      throw new InternalServerErrorException('AUDIT_WRITE_FAILED');
    }

    if (!appended) {
      throw new InternalServerErrorException('AUDIT_CHAIN_CONFLICT');
    }
    return event;
  }

  /**
   * Records an append-only event using trusted server-side context.
   * If another writer advances the chain first, reload the head and retry
   * with a newly created event so the audit trail remains strictly linked.
   */
  async record(input: RecordAuditInput): Promise<AuditEvent> {
    const maxAttempts = 3;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let previousEventHash: string | null;
      try {
        previousEventHash = await this.store.getHeadHash();
      } catch {
        throw new InternalServerErrorException('AUDIT_READ_HEAD_FAILED');
      }

      const event = createAuditEvent({
        ...input,
        eventId: randomUUID(),
        occurredAt: new Date().toISOString(),
        previousEventHash,
      });

      let appended: boolean;
      try {
        appended = await this.store.appendIfHeadMatches(
          event,
          previousEventHash,
        );
      } catch {
        throw new InternalServerErrorException('AUDIT_WRITE_FAILED');
      }

      if (appended) return event;
    }

    throw new InternalServerErrorException('AUDIT_CHAIN_CONFLICT');
  }
}
