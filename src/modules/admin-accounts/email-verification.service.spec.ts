import { createHmac } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { EmailVerificationService } from './email-verification.service';

describe('EmailVerificationService', () => {
  const tx = {
    adminEmailVerification: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    adminAccount: {
      update: jest.fn(),
      findUnique: jest.fn(),
    },
  };
  const prisma = {
    adminAccount: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    adminEmailVerification: {
      count: jest.fn(),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const audit = { recordWithinTransaction: jest.fn() };
  const brevo = { sendVerificationCode: jest.fn() };
  const config = { get: jest.fn().mockReturnValue('a-test-pepper-with-at-least-32-bytes') };
  const service = new EmailVerificationService(
    prisma as never,
    audit as never,
    brevo as never,
    config as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
  });

  it('stores only an HMAC of the code and sends the code through Brevo', async () => {
    prisma.adminAccount.findUnique.mockResolvedValue({
      id: 'account-1', status: 'ACTIVE', email: null, pendingEmail: null, emailVerifiedAt: null,
    });
    prisma.adminAccount.findFirst.mockResolvedValue(null);
    prisma.adminEmailVerification.count.mockResolvedValue(0);
    prisma.adminEmailVerification.findFirst.mockResolvedValue(null);
    tx.adminEmailVerification.updateMany.mockResolvedValue({ count: 0 });
    brevo.sendVerificationCode.mockResolvedValue('<provider-message-id>');

    const result = await service.request('account-1', ' ADMIN@EXAMPLE.COM ');

    expect(result).toMatchObject({ status: 'PENDING', email: 'admin@example.com' });
    expect(tx.adminAccount.update).toHaveBeenCalledWith({
      where: { id: 'account-1' }, data: { pendingEmail: 'admin@example.com' },
    });
    const saved = tx.adminEmailVerification.create.mock.calls[0][0].data;
    expect(saved.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(saved.codeHash).not.toBe('123456');
    expect(brevo.sendVerificationCode).toHaveBeenCalledWith(
      'admin@example.com',
      expect.stringMatching(/^\d{6}$/),
    );
  });

  it('marks the address verified only after a valid one-time code', async () => {
    const code = '246810';
    const email = 'admin@example.com';
    const challengeId = 'challenge-1';
    const pepper = 'a-test-pepper-with-at-least-32-bytes';
    const codeHash = createHmac('sha256', pepper)
      .update(`account-1:${email}:${code}`)
      .digest('hex');
    tx.adminEmailVerification.findFirst.mockResolvedValue({
      id: challengeId,
      adminAccountId: 'account-1',
      email,
      codeHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });
    tx.adminEmailVerification.updateMany.mockResolvedValue({ count: 1 });
    tx.adminAccount.findUnique.mockResolvedValue({ id: 'account-1', pendingEmail: email });

    const result = await service.confirm('account-1', code);

    expect(result).toMatchObject({ status: 'VERIFIED', email });
    expect(tx.adminEmailVerification.update).toHaveBeenCalledWith({
      where: { id: challengeId }, data: { consumedAt: expect.any(Date) },
    });
    expect(tx.adminAccount.update).toHaveBeenCalledWith({
      where: { id: 'account-1' },
      data: { email, pendingEmail: null, emailVerifiedAt: expect.any(Date) },
    });
  });

  it('rejects an incorrect code without verifying the address', async () => {
    tx.adminEmailVerification.findFirst.mockResolvedValue({
      id: 'challenge-2',
      email: 'admin@example.com',
      codeHash: '0'.repeat(64),
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });
    tx.adminEmailVerification.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.confirm('account-1', '000000'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(tx.adminAccount.update).not.toHaveBeenCalled();
  });
});
