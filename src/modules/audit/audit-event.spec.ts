import {
  AuditEventDraft,
  createAuditEvent,
  verifyAuditEvent,
  verifyAuditChain,
} from './audit-event';

describe('audit-event', () => {
  const draft: AuditEventDraft = {
    eventId: 'evt-001',
    occurredAt: '2026-11-28T14:00:00.000Z',
    actorAccountId: 'admin-1',
    actorType: 'HUMAN',
    action: 'ADMIN_PERMISSION_ASSIGN',
    targetAccountId: 'admin-2',
    scope: 'org-1',
    requestId: 'request-001',
    reason: 'Attribution approuvée selon la procédure.',
    outcome: 'SUCCESS',
    previousEventHash: null,
  };

  it('creates a frozen event with a SHA-256 integrity hash', () => {
    const event = createAuditEvent(draft);
    expect(Object.isFrozen(event)).toBe(true);
    expect(event.eventHash).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyAuditEvent(event)).toBe(true);
  });

  it('detects modification of a recorded field', () => {
    const event = createAuditEvent(draft);
    expect(
      verifyAuditEvent({ ...event, reason: 'Motif modifié.' }),
    ).toBe(false);
  });

  it('rejects missing identifiers and reasons', () => {
    expect(() =>
      createAuditEvent({ ...draft, actorAccountId: '  ' }),
    ).toThrow('INVALID_AUDIT_FIELD:actorAccountId');
    expect(() =>
      createAuditEvent({ ...draft, reason: '' }),
    ).toThrow('INVALID_AUDIT_FIELD:reason');
  });

  it('rejects invalid timestamps and previous hashes', () => {
    expect(() =>
      createAuditEvent({ ...draft, occurredAt: 'not-a-date' }),
    ).toThrow('INVALID_AUDIT_FIELD:occurredAt');
    expect(() =>
      createAuditEvent({ ...draft, previousEventHash: 'bad-hash' }),
    ).toThrow('INVALID_AUDIT_FIELD:previousEventHash');
  });

  it('verifies a complete linked chain and detects reordered or removed events', () => {
    const first = createAuditEvent(draft);
    const second = createAuditEvent({
      ...draft,
      eventId: 'evt-002',
      action: 'ADMIN_PERMISSION_REVOKE',
      previousEventHash: first.eventHash,
    });

    expect(verifyAuditChain([first, second])).toBe(true);
    expect(verifyAuditChain([second, first])).toBe(false);
    expect(verifyAuditChain([second])).toBe(false);
    expect(verifyAuditChain([first, first])).toBe(false);
  });

  it('links the next event to the previous event hash', () => {
    const first = createAuditEvent(draft);
    const second = createAuditEvent({
      ...draft,
      eventId: 'evt-002',
      action: 'ADMIN_PERMISSION_REVOKE',
      previousEventHash: first.eventHash,
    });
    expect(second.previousEventHash).toBe(first.eventHash);
    expect(verifyAuditEvent(second)).toBe(true);
  });
});
