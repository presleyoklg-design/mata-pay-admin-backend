import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { AdminInvitationsService } from './admin-invitations.service';

describe('AdminInvitationsService', () => {
  const prisma: any = {
    role: { findUnique: jest.fn() },
    adminAccount: { findFirst: jest.fn() },
    adminInvitation: {
      updateMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    accessChangeRequest: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  const audit: any = { record: jest.fn(), recordWithinTransaction: jest.fn() };
  const auth: any = { hashPasswordForProvisioning: jest.fn().mockResolvedValue('scrypt$hash') };
  const brevo: any = { sendAdminInvitation: jest.fn().mockResolvedValue('message-id') };
  const config: any = { get: jest.fn().mockReturnValue('https://admin.example.test') };
  let service: AdminInvitationsService;

  const actor = {
    accountId: 'inviter-id',
    status: 'ACTIVE' as const,
    permissions: ['admin.invitations.create', 'admin.roles.assign'],
    roleCodes: ['ADM'],
    sessionId: 'session-id',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockReturnValue('https://admin.example.test');
    auth.hashPasswordForProvisioning.mockResolvedValue('scrypt$hash');
    brevo.sendAdminInvitation.mockResolvedValue('message-id');
    service = new AdminInvitationsService(prisma, audit, auth, brevo, config);
  });

  it('does not allow ordinary invitations to provision the Super Admin role', async () => {
    await expect(service.create('staff@example.test', 'SA', actor))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.role.findUnique).not.toHaveBeenCalled();
    expect(brevo.sendAdminInvitation).not.toHaveBeenCalled();
  });

  it('requires both invitation and role-assignment authority', async () => {
    await expect(service.create('staff@example.test', 'AG', {
      ...actor,
      permissions: ['admin.invitations.create'],
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
  });

  it('creates an account pending activation and requests independent role approval after acceptance', async () => {
    const invitation = {
      id: 'invitation-id',
      email: 'staff@example.test',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 60_000),
      invitedByAccountId: 'inviter-id',
      roleId: 'role-id',
      role: { id: 'role-id', code: 'AG' },
    };
    prisma.adminInvitation.findUnique.mockResolvedValue(invitation);
    const tx: any = {
      adminInvitation: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 60_000),
          email: 'staff@example.test',
          roleId: 'role-id',
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      adminAccount: {
        create: jest.fn().mockResolvedValue({
          id: 'new-account-id',
          email: 'staff@example.test',
          professionalIdentifier: 'AG-0001',
          status: 'PENDING',
          createdAt: new Date(),
        }),
      },
      accessChangeRequest: { create: jest.fn().mockResolvedValue({ id: 'role-request-id' }) },
    };
    prisma.$transaction.mockImplementation((callback: (client: any) => unknown) => callback(tx));

    const result = await service.accept({
      token: 'a'.repeat(43),
      email: 'staff@example.test',
      fullName: 'Agent Exemple',
      professionalIdentifier: 'AG-0001',
      password: 'a-secure-password-123',
    });

    expect(result.status).toBe('PENDING');
    expect(tx.adminAccount.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        email: 'staff@example.test',
        status: 'PENDING',
      }),
    }));
    expect(tx.adminAccount.create.mock.calls[0][0].data.roles).toBeUndefined();
    expect(tx.accessChangeRequest.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        kind: 'ROLE_ASSIGN',
        requestedByAccountId: 'inviter-id',
        targetAccountId: 'new-account-id',
        targetRoleId: 'role-id',
      }),
    }));
    expect(audit.recordWithinTransaction).toHaveBeenCalled();
  });

  it('expires an invitation rather than accepting it after its deadline', async () => {
    prisma.adminInvitation.findUnique.mockResolvedValue({
      id: 'expired-invitation',
      email: 'staff@example.test',
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 1_000),
      role: { id: 'role-id', code: 'AG' },
    });
    await expect(service.accept({
      token: 'a'.repeat(43),
      email: 'staff@example.test',
      fullName: 'Agent Exemple',
      professionalIdentifier: 'AG-0001',
      password: 'a-secure-password-123',
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.adminInvitation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'expired-invitation', status: 'PENDING' },
      data: expect.objectContaining({ status: 'EXPIRED' }),
    }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
