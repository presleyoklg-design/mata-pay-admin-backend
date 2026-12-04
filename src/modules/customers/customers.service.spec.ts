import { HttpException, UnauthorizedException } from '@nestjs/common';
import { CustomersService } from './customers.service';

describe('CustomersService profile and session rules', () => {
  const prisma = {
    customerAccount: {
      findUnique: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    customerSession: {
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const audit = { recordWithinTransaction: jest.fn() };
  const config = { get: jest.fn() };
  const brevo = { sendCustomerVerificationCode: jest.fn() };
  let service: CustomersService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CustomersService(
      prisma as never,
      audit as never,
      config as never,
      brevo as never,
    );
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => unknown) =>
      callback(prisma),
    );
    audit.recordWithinTransaction.mockResolvedValue({});
  });

  it('rejects a customer registration for a person under 18 before database access', async () => {
    await expect(service.register({
      email: 'minor@example.test',
      fullName: 'Test Minor',
      password: 'StrongPass123!',
      birthDate: '2010-01-01',
      birthPlace: 'Brazzaville',
      gender: 'MAN' as never,
      country: 'Congo',
      city: 'Brazzaville',
    })).rejects.toThrow('La création d’un compte est réservée aux personnes majeures.');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.customerAccount.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a future birth date before database access', async () => {
    await expect(service.register({
      email: 'future@example.test',
      fullName: 'Test Future',
      password: 'StrongPass123!',
      birthDate: '2099-01-01',
      birthPlace: 'Brazzaville',
      gender: 'MAN' as never,
      country: 'Congo',
      city: 'Brazzaville',
    })).rejects.toThrow('Date de naissance invalide.');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns aggregate customer counts without exposing customer records', async () => {
    prisma.customerAccount.count
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);

    const result = await service.getAdminSummary();

    expect(result).toMatchObject({
      total: 4,
      pendingEmailVerification: 1,
      active: 2,
      suspended: 1,
    });
    expect(result).not.toHaveProperty('items');
    expect(prisma.customerAccount.count).toHaveBeenCalledTimes(4);
  });

  it('returns only the active customer profile fields', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      email: 'client@example.test',
      fullName: 'Client Test',
      phone: null,
      status: 'ACTIVE',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-02T10:00:00.000Z'),
      birthDate: new Date('1990-01-01T00:00:00.000Z'),
      birthPlace: 'Brazzaville',
      gender: 'MAN',
      country: 'Congo',
      city: 'Brazzaville',
      district: 'Bacongo',
      neighborhood: 'Centre',
    });

    const result = await service.getProfile('customer-1');

    expect(prisma.customerAccount.findUnique).toHaveBeenCalledWith({
      where: { id: 'customer-1' },
      select: {
        id: true, email: true, fullName: true, phone: true,
        status: true, createdAt: true, updatedAt: true,
        birthDate: true, birthPlace: true, gender: true, country: true, city: true, district: true, neighborhood: true,
      },
    });
    expect(result).not.toHaveProperty('passwordHash');
  });

  it.each([null, { id: 'customer-1', status: 'SUSPENDED' }])(
    'rejects a missing or inactive customer profile',
    async (account) => {
      prisma.customerAccount.findUnique.mockResolvedValue(account);
      await expect(service.getProfile('customer-1')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    },
  );

  it('normalizes profile updates and records an audit event in the transaction', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      status: 'ACTIVE',
    });
    prisma.customerAccount.update.mockResolvedValue({
      id: 'customer-1',
      email: 'client@example.test',
      fullName: 'Client Test',
      phone: '+242060000000',
      status: 'ACTIVE',
    });

    await expect(service.updateProfile('customer-1', {
      fullName: '  Client   Test  ',
      phone: '  +242060000000  ',
    })).resolves.toMatchObject({
      id: 'customer-1',
      fullName: 'Client Test',
      phone: '+242060000000',
    });

    expect(prisma.customerAccount.update).toHaveBeenCalledWith({
      where: { id: 'customer-1' },
      data: { fullName: 'Client Test', phone: '+242060000000' },
      select: {
        id: true, email: true, fullName: true, phone: true,
        status: true, emailVerifiedAt: true, updatedAt: true,
      },
    });
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        actorAccountId: 'customer-1',
        targetAccountId: 'customer-1',
        action: 'CUSTOMER_PROFILE_UPDATED',
        outcome: 'SUCCESS',
      }),
    );
  });

  it('rejects empty profile updates without touching the database', async () => {
    await expect(service.updateProfile('customer-1', {})).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not update a profile unless the account is active', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      status: 'SUSPENDED',
    });

    await expect(service.updateProfile('customer-1', {
      fullName: 'Updated Name',
    })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.customerAccount.update).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('revokes only the session belonging to the authenticated customer', async () => {
    prisma.customerSession.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.logout('customer-1', 'session-1')).resolves.toBeUndefined();

    expect(prisma.customerSession.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'session-1',
        customerAccountId: 'customer-1',
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('rejects logout when the session is already revoked or belongs elsewhere', async () => {
    prisma.customerSession.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.logout('customer-1', 'session-other')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
