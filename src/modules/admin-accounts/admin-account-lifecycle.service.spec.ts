import { ForbiddenException } from '@nestjs/common';
import {
  AdminAccountLifecycleAction,
  AdminAccountLifecycleRequestStatus,
  AdminAccountStatus,
} from '@prisma/client';
import { AdminAccountLifecycleService } from './admin-account-lifecycle.service';

describe('AdminAccountLifecycleService', () => {
  const prisma = {
    adminAccount: { findUnique: jest.fn(), update: jest.fn() },
    adminSession: { updateMany: jest.fn() },
    adminAccountLifecycleRequest: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const audit = { record: jest.fn(), recordWithinTransaction: jest.fn() };
  let service: AdminAccountLifecycleService;

  const requester = {
    accountId: 'requester-id',
    status: 'ACTIVE' as const,
    permissions: ['admin.accounts.lifecycle.request'],
    roleCodes: ['ADM'],
    sessionId: 'session-requester',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AdminAccountLifecycleService(prisma as any, audit as any);
    prisma.adminAccountLifecycleRequest.findFirst.mockResolvedValue(null);
    audit.recordWithinTransaction.mockResolvedValue({});
    prisma.$transaction.mockImplementation((callback: (tx: any) => unknown) => callback(prisma));
  });

  it('creates an activation request for a pending account without activating it', async () => {
    prisma.adminAccount.findUnique.mockResolvedValue({
      id: 'target-id',
      status: AdminAccountStatus.PENDING,
    });
    prisma.adminAccountLifecycleRequest.create.mockResolvedValue({
      id: 'request-id',
      action: AdminAccountLifecycleAction.ACTIVATE,
      status: AdminAccountLifecycleRequestStatus.REQUESTED,
    });

    await expect(service.create({
      action: 'ACTIVATE',
      targetAccountId: 'target-id',
      reason: 'The personnel file has completed the required checks.',
    }, requester)).resolves.toMatchObject({ id: 'request-id' });

    expect(prisma.adminAccountLifecycleRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          requestedByAccountId: 'requester-id',
          targetAccountId: 'target-id',
          action: AdminAccountLifecycleAction.ACTIVATE,
        }),
      }),
    );
    expect(prisma.adminAccount.update).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'ADMIN_ACCOUNT_LIFECYCLE_REQUESTED' }),
    );
  });

  it('prevents an administrator from requesting a status change to their own account', async () => {
    await expect(service.create({
      action: 'SUSPEND',
      targetAccountId: 'requester-id',
      reason: 'A documented administrative reason is required.',
    }, requester)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.adminAccount.findUnique).not.toHaveBeenCalled();
  });

  it('requires a different authorized administrator to approve and apply activation', async () => {
    const pendingRequest = {
      id: 'request-id',
      action: AdminAccountLifecycleAction.ACTIVATE,
      status: AdminAccountLifecycleRequestStatus.REQUESTED,
      requestedByAccountId: 'requester-id',
      targetAccountId: 'target-id',
      expiresAt: new Date(Date.now() + 60_000),
      targetAccount: { id: 'target-id', status: AdminAccountStatus.PENDING },
    };
    prisma.adminAccountLifecycleRequest.findUnique.mockResolvedValue(pendingRequest);
    const tx = {
      adminAccountLifecycleRequest: {
        findUnique: jest.fn().mockResolvedValue(pendingRequest),
        update: jest.fn().mockResolvedValue({
          ...pendingRequest,
          status: AdminAccountLifecycleRequestStatus.APPLIED,
        }),
      },
      adminAccount: { update: jest.fn().mockResolvedValue({}) },
      adminSession: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    prisma.$transaction.mockImplementation((callback: (client: any) => unknown) => callback(tx));
    const approver = {
      accountId: 'approver-id',
      status: 'ACTIVE' as const,
      permissions: ['admin.accounts.lifecycle.approve'],
      roleCodes: ['DG'],
      sessionId: 'session-approver',
    };

    await expect(service.approve('request-id', approver)).resolves.toMatchObject({
      status: AdminAccountLifecycleRequestStatus.APPLIED,
    });
    expect(tx.adminAccount.update).toHaveBeenCalledWith({
      where: { id: 'target-id' },
      data: { status: AdminAccountStatus.ACTIVE },
    });
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'ADMIN_ACCOUNT_LIFECYCLE_APPROVED_AND_APPLIED' }),
    );
  });

  it.each([
    ['requester', 'requester-id'],
    ['target account', 'target-id'],
  ])('prevents the %s from approving a lifecycle request', async (_label, accountId) => {
    prisma.adminAccountLifecycleRequest.findUnique.mockResolvedValue({
      id: 'request-id',
      requestedByAccountId: 'requester-id',
      targetAccountId: 'target-id',
      status: AdminAccountLifecycleRequestStatus.REQUESTED,
      expiresAt: new Date(Date.now() + 60_000),
      action: AdminAccountLifecycleAction.ACTIVATE,
      targetAccount: { id: 'target-id', status: AdminAccountStatus.PENDING },
    });
    const actor = {
      accountId,
      status: 'ACTIVE' as const,
      permissions: ['admin.accounts.lifecycle.approve'],
      roleCodes: ['DG'],
      sessionId: 'session-actor',
    };
    await expect(service.approve('request-id', actor)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['requester', 'requester-id'],
    ['target account', 'target-id'],
  ])('prevents the %s from rejecting a lifecycle request', async (_label, accountId) => {
    prisma.adminAccountLifecycleRequest.findUnique.mockResolvedValue({
      id: 'request-id',
      requestedByAccountId: 'requester-id',
      targetAccountId: 'target-id',
      status: AdminAccountLifecycleRequestStatus.REQUESTED,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const actor = {
      accountId,
      status: 'ACTIVE' as const,
      permissions: ['admin.accounts.lifecycle.approve'],
      roleCodes: ['DG'],
      sessionId: 'session-actor',
    };
    await expect(service.reject('request-id', 'Motif documenté.', actor))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('marks an expired approval request as expired and does not apply it', async () => {
    prisma.adminAccountLifecycleRequest.findUnique.mockResolvedValue({
      id: 'request-id',
      requestedByAccountId: 'requester-id',
      targetAccountId: 'target-id',
      status: AdminAccountLifecycleRequestStatus.REQUESTED,
      expiresAt: new Date(Date.now() - 1_000),
      action: AdminAccountLifecycleAction.ACTIVATE,
      targetAccount: { id: 'target-id', status: AdminAccountStatus.PENDING },
    });
    const approver = {
      accountId: 'approver-id',
      status: 'ACTIVE' as const,
      permissions: ['admin.accounts.lifecycle.approve'],
      roleCodes: ['DG'],
      sessionId: 'session-approver',
    };
    await expect(service.approve('request-id', approver)).rejects.toThrow('La demande a expiré.');
    expect(prisma.adminAccountLifecycleRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 'request-id', status: AdminAccountLifecycleRequestStatus.REQUESTED },
      data: { status: AdminAccountLifecycleRequestStatus.EXPIRED },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.adminAccount.update).not.toHaveBeenCalled();
  });

  it('revokes every active session when a suspension is approved', async () => {
    const pendingRequest = {
      id: 'request-id',
      action: AdminAccountLifecycleAction.SUSPEND,
      status: AdminAccountLifecycleRequestStatus.REQUESTED,
      requestedByAccountId: 'requester-id',
      targetAccountId: 'target-id',
      expiresAt: new Date(Date.now() + 60_000),
      targetAccount: { id: 'target-id', status: AdminAccountStatus.ACTIVE },
    };
    prisma.adminAccountLifecycleRequest.findUnique.mockResolvedValue(pendingRequest);
    const tx = {
      adminAccountLifecycleRequest: {
        findUnique: jest.fn().mockResolvedValue(pendingRequest),
        update: jest.fn().mockResolvedValue({ ...pendingRequest, status: AdminAccountLifecycleRequestStatus.APPLIED }),
      },
      adminAccount: { update: jest.fn().mockResolvedValue({}) },
      adminSession: { updateMany: jest.fn().mockResolvedValue({ count: 3 }) },
    };
    prisma.$transaction.mockImplementation((callback: (client: any) => unknown) => callback(tx));
    const approver = {
      accountId: 'approver-id',
      status: 'ACTIVE' as const,
      permissions: ['admin.accounts.lifecycle.approve'],
      roleCodes: ['DG'],
      sessionId: 'session-approver',
    };
    await service.approve('request-id', approver);
    expect(tx.adminAccount.update).toHaveBeenCalledWith({
      where: { id: 'target-id' },
      data: { status: AdminAccountStatus.SUSPENDED },
    });
    expect(tx.adminSession.updateMany).toHaveBeenCalledWith({
      where: { adminAccountId: 'target-id', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('rejects lifecycle operations when the actor lacks the required permission', async () => {
    const actor = {
      accountId: 'unprivileged-id',
      status: 'ACTIVE' as const,
      permissions: [],
      roleCodes: ['AG'],
      sessionId: 'session-unprivileged',
    };
    await expect(service.create({
      action: 'ACTIVATE',
      targetAccountId: 'target-id',
      reason: 'Motif documenté.',
    }, actor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.approve('request-id', actor)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.adminAccount.findUnique).not.toHaveBeenCalled();
    expect(prisma.adminAccountLifecycleRequest.findUnique).not.toHaveBeenCalled();
  });
  it('does not allow an inactive administrator to cancel a lifecycle request', async () => {
    const inactiveActor = {
      accountId: 'requester-id',
      status: 'SUSPENDED' as const,
      permissions: ['admin.accounts.lifecycle.cancel'],
      roleCodes: ['ADM'],
      sessionId: 'revoked-session',
    };
    await expect(service.cancel('request-id', inactiveActor)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.adminAccountLifecycleRequest.findUnique).not.toHaveBeenCalled();
  });

});
