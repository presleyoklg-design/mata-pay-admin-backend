import { ForbiddenException } from '@nestjs/common';
import { AccessChangeKind, AccessChangeRequestStatus } from '@prisma/client';
import { AccessChangeRequestsService } from './access-change-requests.service';

describe('AccessChangeRequestsService', () => {
  const prisma = {
    role: { findUnique: jest.fn() },
    permission: { findUnique: jest.fn() },
    adminAccount: { findUnique: jest.fn() },
    adminAccountRole: { findFirst: jest.fn() },
    accessChangeRequest: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const audit = { record: jest.fn(), recordWithinTransaction: jest.fn() };
  let service: AccessChangeRequestsService;

  const requester = {
    accountId: 'requester-id',
    status: 'ACTIVE' as const,
    permissions: ['admin.roles.assign', 'admin.access.requests.approve'],
    roleCodes: ['ADM'],
    sessionId: 'session-requester',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AccessChangeRequestsService(prisma as any, audit as any);
    audit.record.mockResolvedValue({});
    audit.recordWithinTransaction.mockResolvedValue({});
    prisma.$transaction.mockImplementation((callback: (tx: any) => unknown) => callback(prisma));
  });

  it('shows the review queue only to principals with the independent approval permission', async () => {
    prisma.accessChangeRequest.findMany.mockResolvedValue([]);
    await service.list({
      ...requester,
      permissions: ['admin.access.requests.read', 'admin.access.requests.approve'],
    });

    expect(prisma.accessChangeRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
      }),
    );
  });

  it('limits ordinary request listing to requests involving the current account', async () => {
    prisma.accessChangeRequest.findMany.mockResolvedValue([]);
    await service.list({
      ...requester,
      permissions: ['admin.access.requests.read'],
    });

    expect(prisma.accessChangeRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { requestedByAccountId: 'requester-id' },
            { targetAccountId: 'requester-id' },
          ],
        },
      }),
    );
  });

  it('prevents a member of a role from rejecting changes to that role permissions', async () => {
    prisma.accessChangeRequest.findUnique.mockResolvedValue({
      id: 'request-id',
      kind: AccessChangeKind.PERMISSION_ASSIGN,
      status: AccessChangeRequestStatus.REQUESTED,
      requestedByAccountId: 'requester-other',
      targetAccountId: null,
      targetRoleId: 'role-id',
      expiresAt: new Date(Date.now() + 60_000),
    });
    prisma.adminAccountRole.findFirst.mockResolvedValue({
      adminAccountId: 'reviewer-id',
    });
    const reviewer = {
      accountId: 'reviewer-id',
      status: 'ACTIVE' as const,
      permissions: ['admin.access.requests.approve'],
      roleCodes: ['ADM'],
      sessionId: 'session-reviewer',
    };

    await expect(
      service.reject('request-id', 'Decision reason', reviewer),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates a role assignment request without granting the role immediately', async () => {
    prisma.role.findUnique.mockResolvedValue({ id: 'role-id', code: 'AG' });
    prisma.adminAccount.findUnique.mockResolvedValue({
      id: 'target-id',
      status: 'ACTIVE',
    });
    prisma.accessChangeRequest.create.mockResolvedValue({
      id: 'request-id',
      status: AccessChangeRequestStatus.REQUESTED,
    });

    await expect(
      service.create(
        AccessChangeKind.ROLE_ASSIGN,
        {
          roleCode: 'AG',
          targetAccountId: 'target-id',
          reason: 'A documented operational need requires this role.',
        },
        requester,
      ),
    ).resolves.toMatchObject({ id: 'request-id' });

    expect(prisma.accessChangeRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          requestedByAccountId: 'requester-id',
          targetAccountId: 'target-id',
          targetRoleId: 'role-id',
        }),
      }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'ADMIN_ACCESS_CHANGE_REQUESTED' }),
    );
  });

  it('rejects a requester attempting to modify their own roles', async () => {
    prisma.role.findUnique.mockResolvedValue({ id: 'role-id', code: 'AG' });

    await expect(
      service.create(
        AccessChangeKind.ROLE_ASSIGN,
        {
          roleCode: 'AG',
          targetAccountId: 'requester-id',
          reason: 'A documented operational need requires this role.',
        },
        requester,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.accessChangeRequest.create).not.toHaveBeenCalled();
  });

  it('prevents a requester from approving their own pending request', async () => {
    prisma.accessChangeRequest.findUnique.mockResolvedValue({
      id: 'request-id',
      kind: AccessChangeKind.ROLE_ASSIGN,
      status: AccessChangeRequestStatus.REQUESTED,
      requestedByAccountId: 'requester-id',
      targetAccountId: 'target-id',
      targetRoleId: 'role-id',
      approvedByAccountId: null,
      expiresAt: new Date(Date.now() + 60_000),
      targetRole: { id: 'role-id', code: 'AG' },
      permission: null,
    });

    await expect(service.approve('request-id', requester)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not let a role requester approve merely because they can request assignments', async () => {
    const request = {
      id: 'request-id',
      kind: AccessChangeKind.ROLE_ASSIGN,
      status: AccessChangeRequestStatus.REQUESTED,
      requestedByAccountId: 'another-requester',
      targetAccountId: 'target-id',
      targetRoleId: 'role-id',
      approvedByAccountId: null,
      expiresAt: new Date(Date.now() + 60_000),
      targetRole: { id: 'role-id', code: 'AG' },
      permission: null,
    };
    prisma.accessChangeRequest.findUnique.mockResolvedValue(request);
    const requesterOnly = {
      ...requester,
      permissions: ['admin.roles.assign'],
    };

    await expect(service.approve('request-id', requesterOnly)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('applies an approved role assignment atomically through the database transaction', async () => {
    const request = {
      id: 'request-id',
      kind: AccessChangeKind.ROLE_ASSIGN,
      status: AccessChangeRequestStatus.REQUESTED,
      requestedByAccountId: 'requester-id',
      targetAccountId: 'target-id',
      targetRoleId: 'role-id',
      approvedByAccountId: null,
      expiresAt: new Date(Date.now() + 60_000),
    };
    prisma.accessChangeRequest.findUnique.mockResolvedValue({
      ...request,
      targetRole: { id: 'role-id', code: 'AG' },
      permission: null,
    });

    const tx = {
      accessChangeRequest: {
        findUnique: jest.fn().mockResolvedValue(request),
        update: jest.fn()
          .mockResolvedValueOnce({ ...request, status: AccessChangeRequestStatus.APPROVED })
          .mockResolvedValueOnce({ ...request, status: AccessChangeRequestStatus.APPLIED }),
      },
      adminAccount: {
        findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
      },
      adminAccountRole: {
        upsert: jest.fn().mockResolvedValue({}),
      },
      rolePermission: { upsert: jest.fn(), deleteMany: jest.fn() },
    };
    prisma.$transaction.mockImplementation((callback: (tx: any) => unknown) =>
      callback(tx),
    );

    const approver = {
      accountId: 'approver-id',
      status: 'ACTIVE' as const,
      permissions: ['admin.access.requests.approve'],
      roleCodes: ['DG'],
      sessionId: 'session-approver',
    };

    await expect(service.approve('request-id', approver)).resolves.toMatchObject({
      status: AccessChangeRequestStatus.APPLIED,
    });

    expect(tx.adminAccountRole.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { adminAccountId: 'target-id', roleId: 'role-id' },
      }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'ADMIN_ACCESS_CHANGE_APPROVED_AND_APPLIED',
        actorAccountId: 'approver-id',
      }),
    );
  });
  it('requires an active account with the cancel permission before loading a request', async () => {
    await expect(service.cancel('request-id', requester)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.accessChangeRequest.findUnique).not.toHaveBeenCalled();
  });

});
