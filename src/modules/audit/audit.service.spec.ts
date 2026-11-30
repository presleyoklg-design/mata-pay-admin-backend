import { InternalServerErrorException } from '@nestjs/common';
import { AuditEventStore } from './audit-event.store';
import { AuditService, RecordAuditInput } from './audit.service';

describe('AuditService', () => {
  const input: RecordAuditInput = {
    actorAccountId: 'admin-1',
    actorType: 'HUMAN',
    action: 'ADMIN_ROLE_ASSIGN',
    targetAccountId: 'admin-2',
    scope: 'org-1',
    requestId: 'request-001',
    reason: 'Demande approuvée conformément au circuit.',
    outcome: 'SUCCESS',
  };

  let store: jest.Mocked<AuditEventStore>;
  let service: AuditService;

  beforeEach(() => {
    store = {
      getHeadHash: jest.fn().mockResolvedValue(null),
      appendIfHeadMatches: jest.fn().mockResolvedValue(true),
    };
    service = new AuditService(store);
  });

  it('records an audit event using the caller transaction', async () => {
    const transaction = {} as never;
    const event = await service.recordWithinTransaction(transaction, input);
    expect(event.previousEventHash).toBeNull();
    expect(store.getHeadHash).toHaveBeenCalledWith(transaction);
    expect(store.appendIfHeadMatches).toHaveBeenCalledWith(event, null, transaction);
  });

  it('creates and appends an event linked to the current chain head', async () => {
    const event = await service.record(input);

    expect(event.eventId).toBeTruthy();
    expect(Number.isNaN(Date.parse(event.occurredAt))).toBe(false);
    expect(event.previousEventHash).toBeNull();
    expect(store.getHeadHash).toHaveBeenCalledTimes(1);
    expect(store.appendIfHeadMatches).toHaveBeenCalledWith(event, null);
  });

  it('links a new event to the existing chain head', async () => {
    const previousHash = 'a'.repeat(64);
    store.getHeadHash.mockResolvedValue(previousHash);

    const event = await service.record(input);

    expect(event.previousEventHash).toBe(previousHash);
    expect(store.appendIfHeadMatches).toHaveBeenCalledWith(
      event,
      previousHash,
    );
  });

  it('fails closed when another writer changes the chain head concurrently', async () => {
    store.appendIfHeadMatches.mockResolvedValue(false);

    const operation = service.record(input);
    await expect(operation).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
    await expect(operation).rejects.toThrow('AUDIT_CHAIN_CONFLICT');
  });

  it('fails closed when the chain head cannot be read', async () => {
    store.getHeadHash.mockRejectedValue(new Error('storage unavailable'));

    await expect(service.record(input)).rejects.toThrow(
      'AUDIT_READ_HEAD_FAILED',
    );
    expect(store.appendIfHeadMatches).not.toHaveBeenCalled();
  });

  it('fails closed when the event cannot be appended', async () => {
    store.appendIfHeadMatches.mockRejectedValue(new Error('write failed'));

    await expect(service.record(input)).rejects.toThrow('AUDIT_WRITE_FAILED');
  });
});
