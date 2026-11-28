import {
  AssignmentActor,
  AssignmentChange,
  AssignmentPolicy,
} from './assignment.policy';

describe('AssignmentPolicy', () => {
  const policy = new AssignmentPolicy();

  const actor: AssignmentActor = {
    accountId: 'admin-1',
    status: 'ACTIVE',
    permissions: ['admin.roles.assign', 'admin.roles.revoke'],
    organizationScopes: ['org-1'],
  };

  const validChange: AssignmentChange = {
    kind: 'ROLE_ASSIGN',
    targetAccountId: 'admin-2',
    organizationScope: 'org-1',
    requestedByAccountId: 'admin-1',
    approvedByAccountId: 'admin-3',
  };

  it('allows a properly authorized, scoped and independently approved change', () => {
    expect(policy.evaluate(actor, validChange)).toEqual({ allowed: true });
  });

  it.each(['PENDING', 'SUSPENDED', 'DISABLED'] as const)(
    'denies an actor whose account is %s',
    (status) => {
      expect(policy.evaluate({ ...actor, status }, validChange)).toEqual({
        allowed: false,
        reason: 'ACCOUNT_NOT_ACTIVE',
      });
    },
  );

  it('denies changes without the exact required permission', () => {
    expect(
      policy.evaluate(
        { ...actor, permissions: ['admin.roles.revoke'] },
        validChange,
      ),
    ).toEqual({ allowed: false, reason: 'MISSING_PERMISSION' });
  });

  it('denies self-assignment', () => {
    expect(
      policy.evaluate(
        actor,
        { ...validChange, targetAccountId: actor.accountId },
      ),
    ).toEqual({ allowed: false, reason: 'SELF_ASSIGNMENT_FORBIDDEN' });
  });

  it('denies changes outside the actor organizational scope', () => {
    expect(
      policy.evaluate(
        actor,
        { ...validChange, organizationScope: 'org-elsewhere' },
      ),
    ).toEqual({ allowed: false, reason: 'SCOPE_NOT_AUTHORIZED' });
  });

  it('requires an approval identity before a privileged change can proceed', () => {
    const { approvedByAccountId: _approval, ...unapproved } = validChange;
    expect(policy.evaluate(actor, unapproved)).toEqual({
      allowed: false,
      reason: 'APPROVAL_REQUIRED',
    });
  });

  it('binds the approval to the authenticated actor identity', () => {
    expect(
      policy.evaluate(
        actor,
        { ...validChange, approvedByAccountId: 'admin-someone-else' },
      ),
    ).toEqual({
      allowed: false,
      reason: 'APPROVER_IDENTITY_MISMATCH',
    });
  });

  it('prevents requester or target from approving their own change', () => {
    expect(
      policy.evaluate(
        actor,
        { ...validChange, approvedByAccountId: validChange.requestedByAccountId },
      ),
    ).toEqual({ allowed: false, reason: 'SELF_APPROVAL_FORBIDDEN' });

    expect(
      policy.evaluate(
        actor,
        { ...validChange, approvedByAccountId: validChange.targetAccountId },
      ),
    ).toEqual({ allowed: false, reason: 'SELF_APPROVAL_FORBIDDEN' });
  });

  it('requires a distinct permission for permission revocation', () => {
    const permissionRevoke: AssignmentChange = {
      ...validChange,
      kind: 'PERMISSION_REVOKE',
    };
    expect(policy.evaluate(actor, permissionRevoke)).toEqual({
      allowed: false,
      reason: 'MISSING_PERMISSION',
    });
  });
});
