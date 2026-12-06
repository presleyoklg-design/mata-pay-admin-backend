import { HttpException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, createHmac } from 'node:crypto';
import { CustomersService } from './customers.service';

describe('CustomersService profile and session rules', () => {
  const prisma = {
    customerAccount: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    customerSession: {
      updateMany: jest.fn(),
    },
    customerEmailVerification: {
      count: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    customerLoginAttemptBucket: {
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  };
  const audit = { recordWithinTransaction: jest.fn() };
  const config = { get: jest.fn().mockReturnValue('test-pepper-with-at-least-32-bytes-long') };
  const outbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
  let service: CustomersService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CustomersService(
      prisma as never,
      audit as never,
      config as never,
      outbox as never,
    );
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => unknown) =>
      callback(prisma),
    );
    audit.recordWithinTransaction.mockResolvedValue({});
  });

  const validRegistration = {
    email: 'client@example.test',
    fullName: 'Client Test',
    password: 'StrongPass123!',
    birthDate: '2000-01-15',
    birthPlace: 'Brazzaville',
    gender: 'MAN' as const,
    country: 'Congo',
    city: 'Brazzaville',
  };


  it('creates a pending account and queues an encrypted verification email', async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.customerAccount.create.mockResolvedValue({
      id: 'customer-test-1',
      email: 'client@example.test',
      fullName: 'Client Test',
      phone: null,
      status: 'PENDING',
      createdAt: new Date(),
      birthDate: new Date('2000-01-15T00:00:00.000Z'),
      birthPlace: 'Brazzaville',
      gender: 'MAN',
      country: 'Congo',
      city: 'Brazzaville',
      district: null,
      neighborhood: null,
    });

    const result = await service.register(validRegistration, '203.0.113.10');

    expect(result).toEqual({
      status: 'REQUEST_ACCEPTED',
      message: 'Si cette adresse peut recevoir un code, les instructions nécessaires seront envoyées. Si vous avez déjà un compte, utilisez « Se connecter ».',
    });
    expect(prisma.customerEmailVerification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerAccountId: 'customer-test-1',
        email: 'client@example.test',
        codeHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
      }),
    });
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.any(String),
      'client@example.test',
      expect.stringMatching(/^\d{6}$/),
    );
  });


  it('returns the same neutral registration response when the email already exists', async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.customerAccount.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: 'test' },
    ));

    await expect(service.register(validRegistration, '203.0.113.10')).resolves.toEqual({
      status: 'REQUEST_ACCEPTED',
      message: 'Si cette adresse peut recevoir un code, les instructions nécessaires seront envoyées. Si vous avez déjà un compte, utilisez « Se connecter ».',
    });
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('increments failed-login counters atomically and reports a reached quota', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { id: 'email-bucket', failures: 6 },
      { id: 'ip-bucket', failures: 2 },
    ]);

    await expect(service['recordFailure'](['email-bucket', 'ip-bucket']))
      .resolves.toBe(true);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.customerLoginAttemptBucket.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: expect.any(Date) } },
    });
  });

  it('activates a pending customer only after the correct one-time email code', async () => {
    const email = 'client@example.test';
    const code = '246810';
    const pepper = 'test-pepper-with-at-least-32-bytes-long';
    const expectedHash = createHmac('sha256', pepper)
      .update(`customer-test-1:${email}:${code}`)
      .digest('hex');
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-test-1',
      status: 'PENDING',
      emailVerifiedAt: null,
    });
    prisma.customerEmailVerification.findFirst.mockResolvedValue({
      id: 'challenge-test-1',
      customerAccountId: 'customer-test-1',
      email,
      codeHash: expectedHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });
    prisma.customerEmailVerification.updateMany.mockResolvedValue({ count: 1 });
    prisma.customerAccount.update.mockResolvedValue({
      id: 'customer-test-1',
      email,
      fullName: 'Client Test',
      phone: null,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
    });

    const result = await service.confirmEmail(email, code);

    expect(result.status).toBe('VERIFIED');
    expect(prisma.customerAccount.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'customer-test-1' },
      data: { status: 'ACTIVE', emailVerifiedAt: expect.any(Date) },
    }));
    expect(prisma.customerEmailVerification.update).toHaveBeenCalledWith({
      where: { id: 'challenge-test-1' },
      data: { consumedAt: expect.any(Date) },
    });
  });

  it('does not activate a customer when the verification code is incorrect', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-test-1',
      status: 'PENDING',
      emailVerifiedAt: null,
    });
    prisma.customerEmailVerification.findFirst.mockResolvedValue({
      id: 'challenge-test-2',
      customerAccountId: 'customer-test-1',
      email: 'client@example.test',
      codeHash: '0'.repeat(64),
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });
    prisma.customerEmailVerification.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.confirmEmail('client@example.test', '000000'))
      .rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.customerAccount.update).not.toHaveBeenCalled();
  });

  it('atomically rejects registration attempts above the per-email quota', async () => {
    const windowStart = Math.floor(Date.now() / (15 * 60 * 1000)) * (15 * 60 * 1000);
    const emailId = createHash('sha256')
      .update(`customer-registration-email:client@example.test:${windowStart}`)
      .digest('hex');
    const ipId = createHash('sha256')
      .update(`customer-registration-ip:203.0.113.10:${windowStart}`)
      .digest('hex');
    prisma.$queryRaw.mockResolvedValue([
      { id: emailId, failures: 4 },
      { id: ipId, failures: 1 },
    ]);

    await expect(
      service['consumeRegistrationQuota']('client@example.test', '203.0.113.10'),
    ).rejects.toThrow('Trop de demandes de création.');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('atomically rejects registration attempts above the per-IP quota', async () => {
    const windowStart = Math.floor(Date.now() / (15 * 60 * 1000)) * (15 * 60 * 1000);
    const emailId = createHash('sha256')
      .update(`customer-registration-email:client@example.test:${windowStart}`)
      .digest('hex');
    const ipId = createHash('sha256')
      .update(`customer-registration-ip:203.0.113.10:${windowStart}`)
      .digest('hex');
    prisma.$queryRaw.mockResolvedValue([
      { id: emailId, failures: 1 },
      { id: ipId, failures: 16 },
    ]);

    await expect(
      service['consumeRegistrationQuota']('client@example.test', '203.0.113.10'),
    ).rejects.toThrow('Trop de demandes de création.');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });


  it('queues resend delivery and keeps the public response neutral without calling the provider', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      status: 'PENDING',
    });
    prisma.customerEmailVerification.count.mockResolvedValue(0);
    prisma.customerEmailVerification.findFirst.mockResolvedValue(null);
    prisma.customerEmailVerification.create.mockResolvedValue({ id: 'challenge-test-resend' });

    await expect(service.resendVerification('client@example.test')).resolves.toEqual({
      status: 'PENDING_IF_ACCOUNT_EXISTS',
    });
    expect(prisma.customerEmailVerification.findFirst).toHaveBeenCalledWith({
      where: {
        customerAccountId: 'customer-1',
        consumedAt: null,
        createdAt: { gt: expect.any(Date) },
        OR: [
          { outboxJob: { is: null } },
          { outboxJob: { is: { status: { notIn: ['DEAD', 'CANCELLED'] } } } },
        ],
      },
      select: { id: true },
    });
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.any(String),
      'client@example.test',
      expect.stringMatching(/^\d{6}$/),
    );
  });

  it('retries a resend transaction after a PostgreSQL serialization conflict', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      status: 'PENDING',
    });
    prisma.customerEmailVerification.count.mockResolvedValue(0);
    prisma.customerEmailVerification.findFirst.mockResolvedValue(null);
    prisma.customerEmailVerification.create.mockResolvedValue({ id: 'challenge-after-retry' });
    prisma.$transaction
      .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError(
        'Transaction failed due to a write conflict or a deadlock. Please retry your transaction',
        { code: 'P2034', clientVersion: 'test' },
      ))
      .mockImplementationOnce((callback: (tx: typeof prisma) => unknown) => callback(prisma));

    await expect(service.resendVerification('client@example.test')).resolves.toEqual({
      status: 'PENDING_IF_ACCOUNT_EXISTS',
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it('serializes resend quota checks and refuses a sixth daily verification email', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      status: 'PENDING',
    });
    prisma.customerEmailVerification.count.mockResolvedValue(5);
    prisma.customerEmailVerification.findFirst.mockResolvedValue(null);

    await expect(service.resendVerification(' Client@Example.Test ')).resolves.toEqual({
      status: 'PENDING_IF_ACCOUNT_EXISTS',
    });

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.customerEmailVerification.count).toHaveBeenCalledWith({
      where: {
        customerAccountId: 'customer-1',
        createdAt: { gt: expect.any(Date) },
      },
    });
    expect(prisma.customerEmailVerification.create).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('rejects an impossible calendar date before accessing persistence', async () => {
    const error = await service.register({
      ...validRegistration,
      birthDate: '2026-02-31',
    }).catch(reason => reason);

    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe('Date de naissance invalide.');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.customerAccount.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a future birth date before accessing persistence', async () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await expect(service.register({ ...validRegistration, birthDate: future })).rejects.toThrow(
      'Date de naissance invalide.',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.customerAccount.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a person under eighteen before accessing persistence', async () => {
    const underage = new Date();
    underage.setUTCFullYear(underage.getUTCFullYear() - 17);
    const birthDate = underage.toISOString().slice(0, 10);
    await expect(service.register({ ...validRegistration, birthDate })).rejects.toThrow(
      'La création d’un compte est réservée aux personnes majeures.',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.customerAccount.findUnique).not.toHaveBeenCalled();
  });

  it('returns only the active customer profile fields', async () => {
    prisma.customerAccount.findUnique.mockResolvedValue({
      id: 'customer-1',
      email: 'client@example.test',
      fullName: 'Client Test',
      phone: null,
      birthDate: new Date('1990-01-01T00:00:00.000Z'),
      birthPlace: 'Brazzaville', gender: 'MAN', country: 'Congo', city: 'Brazzaville', district: null, neighborhood: null,
      status: 'ACTIVE',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    });

    const result = await service.getProfile('customer-1');

    expect(prisma.customerAccount.findUnique).toHaveBeenCalledWith({
      where: { id: 'customer-1' },
      select: {
        id: true, email: true, fullName: true, phone: true, birthDate: true, birthPlace: true,
        gender: true, country: true, city: true, district: true, neighborhood: true,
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
