import { createCipheriv, randomBytes } from 'node:crypto';
import { CustomerEmailOutboxService } from './customer-email-outbox.service';

describe('CustomerEmailOutboxService', () => {
  const key = 'ab'.repeat(32);
  const prisma = {
    $queryRaw: jest.fn(),
    customerEmailVerification: { findUnique: jest.fn() },
    customerEmailOutbox: { create: jest.fn(), updateMany: jest.fn() },
  };
  const config = { get: jest.fn().mockReturnValue(key) };
  const brevo = { sendCustomerVerificationCode: jest.fn() };
  let service: CustomerEmailOutboxService;

  const encryptedRow = () => {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify({ email: 'client@example.test', code: '123456' }), 'utf8'),
      cipher.final(),
    ]);
    return {
      id: 'job-1',
      verification_id: 'challenge-1',
      payload_ciphertext: ciphertext,
      payload_nonce: nonce,
      payload_tag: cipher.getAuthTag(),
      attempts: 1,
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CustomerEmailOutboxService(prisma as never, config as never, brevo as never);
  });

  it('stores encrypted payload inside the caller transaction', async () => {
    const tx = { customerEmailOutbox: { create: jest.fn().mockResolvedValue({}) } };

    await service.enqueue(tx as never, 'challenge-1', 'client@example.test', '123456');

    const data = tx.customerEmailOutbox.create.mock.calls[0][0].data;
    expect(data.verificationId).toBe('challenge-1');
    expect(data.payloadCiphertext).toBeInstanceOf(Uint8Array);
    expect(data).not.toHaveProperty('recipientEmail');
    expect(JSON.stringify(data)).not.toContain('client@example.test');
    expect(Buffer.from(data.payloadCiphertext).toString('utf8')).not.toContain('123456');
    expect(data.payloadNonce).toHaveLength(12);
    expect(data.payloadTag).toHaveLength(16);
  });

  it('delivers a due job and records only the provider message identifier', async () => {
    prisma.$queryRaw.mockResolvedValue([encryptedRow()]);
    prisma.customerEmailVerification.findUnique.mockResolvedValue({
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    brevo.sendCustomerVerificationCode.mockResolvedValue('provider-message-1');

    await service.runOnce();

    expect(brevo.sendCustomerVerificationCode).toHaveBeenCalledWith(
      'client@example.test',
      '123456',
    );
    expect(prisma.customerEmailOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1', status: 'PROCESSING' },
      data: expect.objectContaining({
        status: 'DELIVERED',
        providerMessageId: 'provider-message-1',
        deliveredAt: expect.any(Date),
        payloadCiphertext: null,
        payloadNonce: null,
        payloadTag: null,
      }),
    }));
  });

  it('cancels expired or consumed challenges without contacting the provider', async () => {
    prisma.$queryRaw.mockResolvedValue([encryptedRow()]);
    prisma.customerEmailVerification.findUnique.mockResolvedValue({
      consumedAt: null,
      expiresAt: new Date(Date.now() - 1_000),
    });

    await service.runOnce();

    expect(brevo.sendCustomerVerificationCode).not.toHaveBeenCalled();
    expect(prisma.customerEmailOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1', status: 'PROCESSING' },
      data: expect.objectContaining({
        status: 'CANCELLED',
        lastErrorCategory: 'CHALLENGE_EXPIRED_OR_USED',
        payloadCiphertext: null,
        payloadNonce: null,
        payloadTag: null,
      }),
    }));
  });

  it('schedules a bounded retry without storing provider error details', async () => {
    prisma.$queryRaw.mockResolvedValue([encryptedRow()]);
    prisma.customerEmailVerification.findUnique.mockResolvedValue({
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    brevo.sendCustomerVerificationCode.mockRejectedValue(new Error('private provider response'));

    await service.runOnce();

    expect(prisma.customerEmailOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1', status: 'PROCESSING' },
      data: expect.objectContaining({
        status: 'PENDING',
        nextAttemptAt: expect.any(Date),
        lastErrorCategory: 'PROVIDER_OR_DECRYPTION_FAILURE',
      }),
    }));
    const update = prisma.customerEmailOutbox.updateMany.mock.calls[0][0];
    expect(JSON.stringify(update)).not.toContain('private provider response');
  });

  it('moves a job to DEAD after the fifth failed delivery attempt', async () => {
    prisma.$queryRaw.mockResolvedValue([{ ...encryptedRow(), attempts: 5 }]);
    prisma.customerEmailVerification.findUnique.mockResolvedValue({
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    brevo.sendCustomerVerificationCode.mockRejectedValue(new Error('provider unavailable'));

    await service.runOnce();

    expect(prisma.customerEmailOutbox.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1', status: 'PROCESSING' },
      data: expect.objectContaining({
        status: 'DEAD',
        nextAttemptAt: null,
        processingStartedAt: null,
        lastErrorCategory: 'PROVIDER_OR_DECRYPTION_FAILURE',
        payloadCiphertext: null,
        payloadNonce: null,
        payloadTag: null,
      }),
    }));
  });
});
