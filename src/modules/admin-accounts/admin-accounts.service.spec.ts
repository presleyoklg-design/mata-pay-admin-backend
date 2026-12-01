import { NotFoundException } from '@nestjs/common';
import { AdminAccountsService } from './admin-accounts.service';

describe('AdminAccountsService', () => {
  const prisma = {
    adminAccount: {
      findUnique: jest.fn(),
    },
  };
  const service = new AdminAccountsService(prisma as never);

  beforeEach(() => jest.clearAllMocks());

  it('returns only safe profile fields and role labels', async () => {
    prisma.adminAccount.findUnique.mockResolvedValue({
      id: 'account-1',
      professionalIdentifier: 'ADM-001',
      email: 'admin@example.com',
      pendingEmail: null,
      emailVerifiedAt: new Date('2026-11-03T10:00:00.000Z'),
      status: 'ACTIVE',
      createdAt: new Date('2026-11-01T10:00:00.000Z'),
      updatedAt: new Date('2026-11-02T10:00:00.000Z'),
      roles: [{ role: { code: 'ADM', name: 'Administrateur central' } }],
    });

    const result = await service.getOwnProfile('account-1');

    expect(prisma.adminAccount.findUnique).toHaveBeenCalledWith({
      where: { id: 'account-1' },
      select: {
        id: true,
        professionalIdentifier: true,
        email: true,
        pendingEmail: true,
        emailVerifiedAt: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        roles: { select: { role: { select: { code: true, name: true } } } },
      },
    });
    expect(result.email).toBe('admin@example.com');
    expect(result.pendingEmail).toBeNull();
    expect(result.emailVerified).toBe(true);
    expect(result.roles).toEqual([
      { code: 'ADM', name: 'Administrateur central' },
    ]);
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('does not expose a profile for a missing account', async () => {
    prisma.adminAccount.findUnique.mockResolvedValue(null);
    await expect(service.getOwnProfile('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
