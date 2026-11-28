import {
  AssignmentRequestSnapshot,
  AssignmentWorkflow,
} from './assignment-workflow';

describe('AssignmentWorkflow', () => {
  const workflow = new AssignmentWorkflow();
  const now = new Date('2026-11-28T10:00:00.000Z');
  const request: AssignmentRequestSnapshot = {
    status: 'REQUESTED',
    requestedByAccountId: 'admin-requester',
    targetAccountId: 'admin-target',
    expiresAt: new Date('2026-11-29T10:00:00.000Z'),
  };

  it('allows a different human to approve a pending request', () => {
    expect(
      workflow.evaluate(
        request,
        'APPROVE',
        { accountId: 'admin-approver', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: true, nextStatus: 'APPROVED' });
  });

  it('prevents the requester from approving their own request', () => {
    expect(
      workflow.evaluate(
        request,
        'APPROVE',
        { accountId: 'admin-requester', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'REQUESTER_CANNOT_APPROVE' });
  });

  it('prevents the target account from approving its own privilege change', () => {
    expect(
      workflow.evaluate(
        request,
        'APPROVE',
        { accountId: 'admin-target', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'APPROVER_NOT_INDEPENDENT' });
  });

  it('allows only the requester to cancel a pending request', () => {
    expect(
      workflow.evaluate(
        request,
        'CANCEL',
        { accountId: 'admin-requester', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: true, nextStatus: 'CANCELLED' });

    expect(
      workflow.evaluate(
        request,
        'CANCEL',
        { accountId: 'admin-other', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'ONLY_REQUESTER_CAN_CANCEL' });
  });

  it('does not allow a request to be applied before approval', () => {
    expect(
      workflow.evaluate(
        request,
        'APPLY',
        { accountId: 'system-worker', kind: 'SYSTEM' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'REQUEST_NOT_APPROVED' });
  });

  it('allows the system to apply a valid approved request before expiry', () => {
    const approved: AssignmentRequestSnapshot = {
      ...request,
      status: 'APPROVED',
      approvedByAccountId: 'admin-approver',
    };
    expect(
      workflow.evaluate(
        approved,
        'APPLY',
        { accountId: 'system-worker', kind: 'SYSTEM' },
        now,
      ),
    ).toEqual({ allowed: true, nextStatus: 'APPLIED' });
  });

  it('does not allow a human actor to apply an approved request', () => {
    const approved: AssignmentRequestSnapshot = {
      ...request,
      status: 'APPROVED',
      approvedByAccountId: 'admin-approver',
    };
    expect(
      workflow.evaluate(
        approved,
        'APPLY',
        { accountId: 'admin-approver', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'ONLY_SYSTEM_CAN_APPLY' });
  });

  it('rejects approval after expiry and permits expiry processing', () => {
    const expiredAt = new Date('2026-11-28T09:59:59.000Z');
    const expiredRequest = { ...request, expiresAt: expiredAt };
    expect(
      workflow.evaluate(
        expiredRequest,
        'APPROVE',
        { accountId: 'admin-approver', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'REQUEST_EXPIRED' });

    expect(
      workflow.evaluate(
        expiredRequest,
        'EXPIRE',
        { accountId: 'system-worker', kind: 'SYSTEM' },
        now,
      ),
    ).toEqual({ allowed: true, nextStatus: 'EXPIRED' });
  });

  it('reserves expiry processing for the system', () => {
    const expiredRequest = {
      ...request,
      expiresAt: new Date('2026-11-28T09:59:59.000Z'),
    };
    expect(
      workflow.evaluate(
        expiredRequest,
        'EXPIRE',
        { accountId: 'admin-operator', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'ONLY_SYSTEM_CAN_EXPIRE' });
  });

  it('fails closed when the request expiry date is invalid', () => {
    const invalidRequest = {
      ...request,
      expiresAt: new Date('invalid-date'),
    };

    expect(
      workflow.evaluate(
        invalidRequest,
        'APPROVE',
        { accountId: 'admin-approver', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'INVALID_REQUEST_EXPIRY' });

    expect(
      workflow.evaluate(
        invalidRequest,
        'EXPIRE',
        { accountId: 'system-worker', kind: 'SYSTEM' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'INVALID_REQUEST_EXPIRY' });
  });

  it('fails closed when the actor identity is empty', () => {
    expect(
      workflow.evaluate(
        request,
        'APPROVE',
        { accountId: '   ', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'INVALID_ACTOR' });
  });

  it('does not permit applying an approved request after expiry', () => {
    const approved: AssignmentRequestSnapshot = {
      ...request,
      status: 'APPROVED',
      approvedByAccountId: 'admin-approver',
      expiresAt: new Date('2026-11-28T09:59:59.000Z'),
    };
    expect(
      workflow.evaluate(
        approved,
        'APPLY',
        { accountId: 'system-worker', kind: 'SYSTEM' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'REQUEST_EXPIRED' });
  });

  it('rejects an approval identity that is the requester or target during application', () => {
    for (const invalidApprover of ['admin-requester', 'admin-target']) {
      const approved: AssignmentRequestSnapshot = {
        ...request,
        status: 'APPROVED',
        approvedByAccountId: invalidApprover,
      };
      expect(
        workflow.evaluate(
          approved,
          'APPLY',
          { accountId: 'system-worker', kind: 'SYSTEM' },
          now,
        ),
      ).toEqual({ allowed: false, reason: 'INVALID_APPROVER' });
    }
  });

  it('does not allow a terminal request to be approved again', () => {
    expect(
      workflow.evaluate(
        { ...request, status: 'REJECTED' },
        'APPROVE',
        { accountId: 'admin-approver', kind: 'HUMAN' },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'INVALID_TRANSITION' });
  });
});
