/**
 * Policy checks for privileged role/permission changes.
 *
 * This is a pure policy layer, not a persistence or execution service.
 * Inputs must be assembled by trusted backend code from authenticated identity,
 * database permissions and server-side organizational assignments.
 */
export type AssignmentChangeKind =
  | 'ROLE_ASSIGN'
  | 'ROLE_REVOKE'
  | 'PERMISSION_ASSIGN'
  | 'PERMISSION_REVOKE';

export interface AssignmentActor {
  readonly accountId: string;
  readonly status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
  readonly permissions: readonly string[];
  readonly organizationScopes: readonly string[];
}

export interface AssignmentChange {
  readonly kind: AssignmentChangeKind;
  readonly targetAccountId: string;
  readonly organizationScope: string;
  readonly requestedByAccountId: string;
  readonly approvedByAccountId?: string;
}

export type AssignmentPolicyResult =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason:
        | 'ACCOUNT_NOT_ACTIVE'
        | 'MISSING_PERMISSION'
        | 'SELF_ASSIGNMENT_FORBIDDEN'
        | 'SCOPE_NOT_AUTHORIZED'
        | 'APPROVAL_REQUIRED'
        | 'APPROVER_IDENTITY_MISMATCH'
        | 'SELF_APPROVAL_FORBIDDEN';
    };

const REQUIRED_PERMISSION: Record<AssignmentChangeKind, string> = {
  ROLE_ASSIGN: 'admin.roles.assign',
  ROLE_REVOKE: 'admin.roles.revoke',
  PERMISSION_ASSIGN: 'admin.permissions.assign',
  PERMISSION_REVOKE: 'admin.permissions.revoke',
};

export class AssignmentPolicy {
  evaluate(
    actor: AssignmentActor,
    change: AssignmentChange,
  ): AssignmentPolicyResult {
    if (actor.status !== 'ACTIVE') {
      return { allowed: false, reason: 'ACCOUNT_NOT_ACTIVE' };
    }

    const requiredPermission = REQUIRED_PERMISSION[change.kind];
    if (!actor.permissions.includes(requiredPermission)) {
      return { allowed: false, reason: 'MISSING_PERMISSION' };
    }

    if (actor.accountId === change.targetAccountId) {
      return { allowed: false, reason: 'SELF_ASSIGNMENT_FORBIDDEN' };
    }

    if (!actor.organizationScopes.includes(change.organizationScope)) {
      return { allowed: false, reason: 'SCOPE_NOT_AUTHORIZED' };
    }

    if (!change.approvedByAccountId) {
      return { allowed: false, reason: 'APPROVAL_REQUIRED' };
    }

    if (change.approvedByAccountId !== actor.accountId) {
      return { allowed: false, reason: 'APPROVER_IDENTITY_MISMATCH' };
    }

    if (
      change.approvedByAccountId === change.requestedByAccountId ||
      change.approvedByAccountId === change.targetAccountId
    ) {
      return { allowed: false, reason: 'SELF_APPROVAL_FORBIDDEN' };
    }

    return { allowed: true };
  }
}
