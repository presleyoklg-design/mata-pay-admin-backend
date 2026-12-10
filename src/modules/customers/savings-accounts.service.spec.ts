import { UnauthorizedException } from '@nestjs/common';
import { SavingsAccountsService } from './savings-accounts.service';

describe('SavingsAccountsService eligibility', () => {
  const prisma = {
    customerAccount: { findUnique: jest.fn() },
    savingsAccount: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const audit = { recordWithinTransaction: jest.fn() };
  let service: SavingsAccountsService;

  const adultBirthDate = () => {
    const date = new Date();
    date.setUTCFullYear(date.getUTCFullYear() - 25);
    return date;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new SavingsAccountsService(prisma as never, audit as never);
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => unknown) =>
      callback(prisma),
    );
    audit.recordWithinTransaction.mockResolvedValue({});
    prisma.customerAccount.findUnique.mockResolvedValue({
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      birthDate: adultBirthDate(),
    });
  });

  it('refuses savings-account listing for a customer under eighteen', async () => {
    const birthDate = new Date();
    birthDate.setUTCFullYear(birthDate.getUTCFullYear() - 17);
    prisma.customerAccount.findUnique.mockResolvedValue({
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      birthDate,
    });

    await expect(service.listForCustomer('customer-1'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.savingsAccount.findMany).not.toHaveBeenCalled();
  });

  it('refuses savings-account opening for a customer under eighteen', async () => {
    const birthDate = new Date();
    birthDate.setUTCFullYear(birthDate.getUTCFullYear() - 17);
    prisma.customerAccount.findUnique.mockResolvedValue({
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      birthDate,
    });

    await expect(service.openForCustomer('customer-1', 'SIMPLE' as never))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.savingsAccount.create).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('refuses savings access when the email has not been verified', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      status: 'ACTIVE',
      emailVerifiedAt: null,
      birthDate: adultBirthDate(),
    });

    await expect(service.listForCustomer('customer-1'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.savingsAccount.findMany).not.toHaveBeenCalled();
  });

  it('refuses savings access when the customer account is not active', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      status: 'PENDING',
      emailVerifiedAt: new Date(),
      birthDate: adultBirthDate(),
    });

    await expect(service.listForCustomer('customer-1'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.savingsAccount.findMany).not.toHaveBeenCalled();
  });

  it('opens a prototype savings account for an eligible adult customer', async () => {
    prisma.savingsAccount.findFirst.mockResolvedValue(null);
    prisma.savingsAccount.create.mockImplementation(async ({ data }) => ({
      id: data.id,
      accountNumber: data.accountNumber,
      productType: data.productType,
      status: data.status,
      currency: data.currency,
      openedAt: new Date(),
      createdAt: new Date(),
    }));

    const result = await service.openForCustomer('customer-1', 'SIMPLE' as never);

    expect(result).toMatchObject({
      productType: 'SIMPLE',
      status: 'ACTIVE',
      currency: 'XAF',
    });
    expect(prisma.savingsAccount.create).toHaveBeenCalledTimes(1);
    expect(audit.recordWithinTransaction).toHaveBeenCalledTimes(1);
  });
});
