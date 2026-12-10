import {
  AccessChangeRequestStatus,
  AdminAccountLifecycleRequestStatus,
} from '@prisma/client';
import { PendingRequestExpiryService } from './pending-request-expiry.service';

describe('PendingRequestExpiryService', () => {
  const prisma = {
    accessChangeRequest: { findMany: jest.fn() },
    adminAccountLifecycleRequest: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const tx = {
    accessChangeRequest: { updateMany: jest.fn() },
    adminAccountLifecycleRequest: { updateMany: jest.fn() },
  };
  const audit = { recordWithinTransaction: jest.fn() };
  let service: PendingRequestExpiryService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PendingRequestExpiryService(prisma as any, audit as any);
    prisma.accessChangeRequest.findMany.mockResolvedValue([]);
    prisma.adminAccountLifecycleRequest.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation((callback: (transaction: any) => unknown) =>
      callback(tx),
    );
    tx.accessChangeRequest.updateMany.mockResolvedValue({ count: 1 });
    tx.adminAccountLifecycleRequest.updateMany.mockResolvedValue({ count: 1 });
    audit.recordWithinTransaction.mockResolvedValue({});
  });

  it('expires due access requests and records a system audit event atomically', async () => {
    prisma.accessChangeRequest.findMany.mockResolvedValue([
      { id: 'access-request', targetAccountId: 'target-account', targetRoleId: 'role-id' },
    ]);

    await expect(service.expireDueRequests(new Date('2026-12-10T12:00:00.000Z'))).resolves.toBe(1);

    expect(tx.accessChangeRequest.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'access-request',
        status: AccessChangeRequestStatus.REQUESTED,
        expiresAt: { lte: new Date('2026-12-10T12:00:00.000Z') },
      },
      data: { status: AccessChangeRequestStatus.EXPIRED },
    });
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorType: 'SYSTEM',
        action: 'ADMIN_ACCESS_CHANGE_REQUEST_EXPIRED',
        targetAccountId: 'target-account',
      }),
    );
  });

  it('expires due lifecycle requests and records a system audit event atomically', async () => {
    prisma.adminAccountLifecycleRequest.findMany.mockResolvedValue([
      { id: 'lifecycle-request', targetAccountId: 'target-account' },
    ]);

    await expect(service.expireDueRequests()).resolves.toBe(1);

    expect(tx.adminAccountLifecycleRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'lifecycle-request',
          status: AdminAccountLifecycleRequestStatus.REQUESTED,
        }),
        data: { status: AdminAccountLifecycleRequestStatus.EXPIRED },
      }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorType: 'SYSTEM',
        action: 'ADMIN_ACCOUNT_LIFECYCLE_REQUEST_EXPIRED',
        targetAccountId: 'target-account',
      }),
    );
  });

  it('does not append an audit event when another worker already expired a request', async () => {
    prisma.accessChangeRequest.findMany.mockResolvedValue([
      { id: 'raced-request', targetAccountId: 'target-account', targetRoleId: 'role-id' },
    ]);
    tx.accessChangeRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.expireDueRequests()).resolves.toBe(0);
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });
});
