import { createHash } from 'node:crypto';

/**
 * Minimal, privacy-conscious audit record for privileged administration.
 * Build this only in trusted backend code; never accept these fields as a
 * ready-made audit event from a browser or mobile client.
 */
export type AuditActorType = 'HUMAN' | 'SYSTEM';
export type AuditOutcome = 'SUCCESS' | 'DENIED' | 'FAILED';

export interface AuditEventDraft {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly actorAccountId: string;
  readonly actorType: AuditActorType;
  readonly action: string;
  readonly targetAccountId: string;
  readonly scope: string;
  readonly requestId: string;
  readonly reason: string;
  readonly outcome: AuditOutcome;
  readonly previousEventHash: string | null;
}

export interface AuditEvent extends AuditEventDraft {
  readonly eventHash: string;
}

const REQUIRED_TEXT_FIELDS: readonly (keyof AuditEventDraft)[] = [
  'eventId',
  'occurredAt',
  'actorAccountId',
  'action',
  'targetAccountId',
  'scope',
  'requestId',
  'reason',
];

function canonicalPayload(draft: AuditEventDraft): string {
  return JSON.stringify({
    eventId: draft.eventId,
    occurredAt: draft.occurredAt,
    actorAccountId: draft.actorAccountId,
    actorType: draft.actorType,
    action: draft.action,
    targetAccountId: draft.targetAccountId,
    scope: draft.scope,
    requestId: draft.requestId,
    reason: draft.reason,
    outcome: draft.outcome,
    previousEventHash: draft.previousEventHash,
  });
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createAuditEvent(draft: AuditEventDraft): AuditEvent {
  for (const field of REQUIRED_TEXT_FIELDS) {
    const value = draft[field];
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error(`INVALID_AUDIT_FIELD:${field}`);
    }
  }

  if (Number.isNaN(Date.parse(draft.occurredAt))) {
    throw new Error('INVALID_AUDIT_FIELD:occurredAt');
  }
  if (!['HUMAN', 'SYSTEM'].includes(draft.actorType)) {
    throw new Error('INVALID_AUDIT_FIELD:actorType');
  }
  if (!['SUCCESS', 'DENIED', 'FAILED'].includes(draft.outcome)) {
    throw new Error('INVALID_AUDIT_FIELD:outcome');
  }
  if (
    draft.previousEventHash !== null &&
    !/^[a-f0-9]{64}$/.test(draft.previousEventHash)
  ) {
    throw new Error('INVALID_AUDIT_FIELD:previousEventHash');
  }

  const event = {
    ...draft,
    eventHash: sha256(canonicalPayload(draft)),
  };
  return Object.freeze(event);
}

/** Detects edits to a record; chain-head anchoring and storage are separate. */
export function verifyAuditEvent(event: AuditEvent): boolean {
  const { eventHash, ...draft } = event;
  return /^[a-f0-9]{64}$/.test(eventHash) &&
    eventHash === sha256(canonicalPayload(draft));
}

/**
 * Verifies event integrity and linkage in chronological storage order.
 * The first event must start a chain with a null previous hash.
 */
export function verifyAuditChain(events: readonly AuditEvent[]): boolean {
  const seenIds = new Set<string>();
  let expectedPreviousHash: string | null = null;

  for (const event of events) {
    if (seenIds.has(event.eventId)) return false;
    if (event.previousEventHash !== expectedPreviousHash) return false;
    if (!verifyAuditEvent(event)) return false;
    seenIds.add(event.eventId);
    expectedPreviousHash = event.eventHash;
  }

  return true;
}
