import { HttpException, UnauthorizedException } from '@nestjs/common';
import { CustomersService } from './customers.service';

describe('CustomersService profile and session rules', () => {
  const prisma = {
    customerAccount: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    customerSession: {
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const audit = { recordWithinTransaction: jest.fn() };
  const config = { get: jest.fn() };
  const brevo = { sendCustomerVerificationCode: jest.fn() };
  const sms = { assertReadyToSend: jest.fn(), sendVerificationCode: jest.fn() };
  let service: CustomersService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CustomersService(
      prisma as never,
      audit as never,
      config as never,
      brevo as never,
      sms as never,
    );
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => unknown) =>
      callback(prisma),
    );
    audit.recordWithinTransaction.mockResolvedValue({});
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
    });

    const result = await service.getProfile('customer-1');

    expect(prisma.customerAccount.findUnique).toHaveBeenCalledWith({
      where: { id: 'customer-1' },
      select: {
        id: true, email: true, fullName: true, phone: true,
        status: true, createdAt: true, updatedAt: true,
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

  it('normalizes profile updates, clears phone verification after a phone change, and records an audit event', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      status: 'ACTIVE',
      email: 'client@example.test',
    });
    prisma.customerAccount.update.mockResolvedValue({
      id: 'customer-1',
      email: 'client@example.test',
      fullName: 'Client Test',
      phone: '+242060000000',
      phoneVerifiedAt: null,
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
      data: {
        fullName: 'Client Test',
        phone: '+242060000000',
        phoneVerifiedAt: null,
      },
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
      email: 'client@example.test',
    });

    await expect(service.updateProfile('customer-1', {
      fullName: 'Updated Name',
    })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.customerAccount.update).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('prevents a phone-only customer from removing their only login identifier', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      status: 'ACTIVE',
      email: null,
    });

    await expect(service.updateProfile('customer-1', {
      phone: null,
    })).rejects.toBeInstanceOf(HttpException);
    expect(prisma.customerAccount.update).not.toHaveBeenCalled();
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
