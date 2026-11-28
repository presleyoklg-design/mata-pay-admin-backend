/**
 * Lifecycle rules for privileged assignment requests.
 *
 * Pure state-transition policy only: it does not write permissions, persist
 * requests, authenticate actors or emit audit events.
 */
export type AssignmentRequestStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'APPLIED'
  | 'EXPIRED';

export type AssignmentWorkflowAction =
  | 'APPROVE'
  | 'REJECT'
  | 'CANCEL'
  | 'APPLY'
  | 'EXPIRE';

export interface AssignmentRequestSnapshot {
  readonly status: AssignmentRequestStatus;
  readonly requestedByAccountId: string;
  readonly targetAccountId: string;
  readonly approvedByAccountId?: string;
  readonly expiresAt: Date;
}

export interface AssignmentWorkflowActor {
  readonly accountId: string;
  readonly kind: 'HUMAN' | 'SYSTEM';
}

export type AssignmentWorkflowResult =
  | { readonly allowed: true; readonly nextStatus: AssignmentRequestStatus }
  | {
      readonly allowed: false;
      readonly reason:
        | 'INVALID_TRANSITION'
        | 'REQUESTER_CANNOT_APPROVE'
        | 'APPROVER_NOT_INDEPENDENT'
        | 'ONLY_REQUESTER_CAN_CANCEL'
        | 'ONLY_SYSTEM_CAN_APPLY'
        | 'ONLY_SYSTEM_CAN_EXPIRE'
        | 'REQUEST_NOT_APPROVED'
        | 'REQUEST_EXPIRED'
        | 'REQUEST_NOT_EXPIRED'
        | 'INVALID_APPROVER'
        | 'INVALID_REQUEST_EXPIRY'
        | 'INVALID_ACTOR'
        | 'INVALID_CURRENT_TIME';
    };

export class AssignmentWorkflow {
  evaluate(
    request: AssignmentRequestSnapshot,
    action: AssignmentWorkflowAction,
    actor: AssignmentWorkflowActor,
    now: Date,
  ): AssignmentWorkflowResult {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
      return { allowed: false, reason: 'INVALID_CURRENT_TIME' };
    }

    if (!(request.expiresAt instanceof Date) || !Number.isFinite(request.expiresAt.getTime())) {
      return { allowed: false, reason: 'INVALID_REQUEST_EXPIRY' };
    }

    if (
      !actor ||
      typeof actor.accountId !== 'string' ||
      !actor.accountId.trim() ||
      !['HUMAN', 'SYSTEM'].includes(actor.kind)
    ) {
      return { allowed: false, reason: 'INVALID_ACTOR' };
    }

    if (
      (request.status === 'REQUESTED' || request.status === 'APPROVED') &&
      now.getTime() >= request.expiresAt.getTime() &&
      action !== 'EXPIRE'
    ) {
      return { allowed: false, reason: 'REQUEST_EXPIRED' };
    }

    if (request.status !== 'REQUESTED' && action !== 'APPLY' && action !== 'EXPIRE') {
      return { allowed: false, reason: 'INVALID_TRANSITION' };
    }

    switch (action) {
      case 'APPROVE':
        if (actor.kind !== 'HUMAN') {
          return { allowed: false, reason: 'REQUESTER_CANNOT_APPROVE' };
        }
        if (actor.accountId === request.requestedByAccountId) {
          return { allowed: false, reason: 'REQUESTER_CANNOT_APPROVE' };
        }
        if (actor.accountId === request.targetAccountId) {
          return { allowed: false, reason: 'APPROVER_NOT_INDEPENDENT' };
        }
        return { allowed: true, nextStatus: 'APPROVED' };

      case 'REJECT':
        if (actor.kind !== 'HUMAN' || actor.accountId === request.requestedByAccountId) {
          return { allowed: false, reason: 'REQUESTER_CANNOT_APPROVE' };
        }
        return { allowed: true, nextStatus: 'REJECTED' };

      case 'CANCEL':
        if (actor.accountId !== request.requestedByAccountId) {
          return { allowed: false, reason: 'ONLY_REQUESTER_CAN_CANCEL' };
        }
        return { allowed: true, nextStatus: 'CANCELLED' };

      case 'APPLY':
        if (request.status !== 'APPROVED' || !request.approvedByAccountId) {
          return { allowed: false, reason: 'REQUEST_NOT_APPROVED' };
        }
        if (
          request.approvedByAccountId === request.requestedByAccountId ||
          request.approvedByAccountId === request.targetAccountId
        ) {
          return { allowed: false, reason: 'INVALID_APPROVER' };
        }
        if (actor.kind !== 'SYSTEM') {
          return { allowed: false, reason: 'ONLY_SYSTEM_CAN_APPLY' };
        }
        if (now.getTime() >= request.expiresAt.getTime()) {
          return { allowed: false, reason: 'REQUEST_EXPIRED' };
        }
        return { allowed: true, nextStatus: 'APPLIED' };

      case 'EXPIRE':
        if (actor.kind !== 'SYSTEM') {
          return { allowed: false, reason: 'ONLY_SYSTEM_CAN_EXPIRE' };
        }
        if (now.getTime() < request.expiresAt.getTime()) {
          return { allowed: false, reason: 'REQUEST_NOT_EXPIRED' };
        }
        if (request.status !== 'REQUESTED' && request.status !== 'APPROVED') {
          return { allowed: false, reason: 'INVALID_TRANSITION' };
        }
        return { allowed: true, nextStatus: 'EXPIRED' };
    }
  }
}
