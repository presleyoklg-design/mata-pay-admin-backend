import { Prisma } from '@prisma/client';
import { AuditEvent } from './audit-event';

/**
 * Persistence boundary for the audit chain.
 *
 * Implementations must enforce appendIfHeadMatches atomically (transaction /
 * compare-and-swap), reject duplicate event IDs, and never expose update/delete.
 */
export interface AuditEventStore {
  getHeadHash(transaction?: Prisma.TransactionClient): Promise<string | null>;
  appendIfHeadMatches(
    event: AuditEvent,
    expectedPreviousHash: string | null,
    transaction?: Prisma.TransactionClient,
  ): Promise<boolean>;
}

export const AUDIT_EVENT_STORE = Symbol('AUDIT_EVENT_STORE');
