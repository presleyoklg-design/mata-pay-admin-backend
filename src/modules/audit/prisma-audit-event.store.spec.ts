import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { createAuditEvent } from './audit-event';
import { PrismaAuditEventStore } from './prisma-audit-event.store';

describe('PrismaAuditEventStore', () => {
  const event = createAuditEvent({
    eventId: '00000000-0000-4000-8000-000000000001',
    occurredAt: '2026-11-28T10:00:00.000Z',
    actorAccountId: 'admin-1',
    actorType: 'HUMAN',
    action: 'ADMIN_ROLE_ASSIGN',
    targetAccountId: 'admin-2',
    scope: 'org-1',
    requestId: 'request-001',
    reason: 'Demande approuvée.',
    outcome: 'SUCCESS',
    previousEventHash: null,
  });

  let transactionMock: {
    auditChainHead: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
    };
    auditEvent: {
      create: jest.Mock;
    };
  };
  let prismaMock: {
    auditChainHead: { findUnique: jest.Mock };
    $transaction: jest.Mock;
  };
  let store: PrismaAuditEventStore;

  beforeEach(() => {
    transactionMock = {
      auditChainHead: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
      },
      auditEvent: {
        create: jest.fn().mockResolvedValue(event),
      },
    };

    prismaMock = {
      auditChainHead: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(
        async (
          callback: (transaction: typeof transactionMock) => Promise<boolean>,
        ) => callback(transactionMock),
      ),
    };

    store = new PrismaAuditEventStore(
      prismaMock as unknown as PrismaService,
    );
  });

  it('returns null when no chain head exists', async () => {
    await expect(store.getHeadHash()).resolves.toBeNull();
    expect(prismaMock.auditChainHead.findUnique).toHaveBeenCalledWith({
      where: { id: 'global' },
      select: { eventHash: true },
    });
  });

  it('returns the stored chain head hash', async () => {
    const hash = 'a'.repeat(64);
    prismaMock.auditChainHead.findUnique.mockResolvedValue({ eventHash: hash });

    await expect(store.getHeadHash()).resolves.toBe(hash);
  });

  it('propagates errors when reading the chain head', async () => {
    const readError = new Error('database unavailable');
    prismaMock.auditChainHead.findUnique.mockRejectedValue(readError);

    await expect(store.getHeadHash()).rejects.toBe(readError);
  });

  it('stores the event and advances the chain head atomically', async () => {
    const appended = await store.appendIfHeadMatches(event, null);

    expect(appended).toBe(true);
    expect(prismaMock.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    expect(transactionMock.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventId: event.eventId,
        occurredAt: new Date(event.occurredAt),
        actorAccountId: event.actorAccountId,
        actorType: event.actorType,
        action: event.action,
        targetAccountId: event.targetAccountId,
        scope: event.scope,
        requestId: event.requestId,
        reason: event.reason,
        outcome: event.outcome,
        previousEventHash: null,
        eventHash: event.eventHash,
      }),
    });
    expect(transactionMock.auditChainHead.upsert).toHaveBeenCalledWith({
      where: { id: 'global' },
      create: { id: 'global', eventHash: event.eventHash },
      update: { eventHash: event.eventHash },
    });
  });

  it('does not write when the stored head differs from the expected head', async () => {
    transactionMock.auditChainHead.findUnique.mockResolvedValue({
      eventHash: 'b'.repeat(64),
    });

    await expect(store.appendIfHeadMatches(event, null)).resolves.toBe(false);
    expect(transactionMock.auditEvent.create).not.toHaveBeenCalled();
    expect(transactionMock.auditChainHead.upsert).not.toHaveBeenCalled();
  });

  it('does not write when the expected previous hash is stale', async () => {
    transactionMock.auditChainHead.findUnique.mockResolvedValue({
      eventHash: 'a'.repeat(64),
    });

    await expect(
      store.appendIfHeadMatches(event, 'c'.repeat(64)),
    ).resolves.toBe(false);
    expect(transactionMock.auditEvent.create).not.toHaveBeenCalled();
  });

  it('converts a serializable transaction conflict into a retryable false result', async () => {
    prismaMock.$transaction.mockRejectedValue(
      Object.assign(new Error('serialization conflict'), { code: 'P2034' }),
    );

    await expect(store.appendIfHeadMatches(event, null)).resolves.toBe(false);
  });

  it('propagates duplicate-key and other storage errors', async () => {
    const duplicateError = Object.assign(new Error('duplicate event'), {
      code: 'P2002',
    });
    prismaMock.$transaction.mockRejectedValue(duplicateError);

    await expect(store.appendIfHeadMatches(event, null)).rejects.toBe(
      duplicateError,
    );
  });
});
