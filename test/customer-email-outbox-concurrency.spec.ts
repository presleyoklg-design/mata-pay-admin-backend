import { createCipheriv, randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { CustomerEmailOutboxService } from '../src/modules/customers/customer-email-outbox.service';

const databaseAvailable = Boolean(process.env.DATABASE_URL);
const integration = databaseAvailable ? describe : describe.skip;

integration('Customer email outbox PostgreSQL concurrency', () => {
  const prisma = new PrismaClient();
  const key = 'cd'.repeat(32);
  const brevo = { sendCustomerVerificationCode: jest.fn().mockResolvedValue('provider-message-concurrent') };
  const config = { get: jest.fn().mockReturnValue(key) };
  const workerA = new CustomerEmailOutboxService(prisma as never, config as never, brevo as never);
  const workerB = new CustomerEmailOutboxService(prisma as never, config as never, brevo as never);
  let customerId: string | undefined;
  let verificationId: string | undefined;
  let outboxId: string | undefined;

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('claims a single job only once when two workers poll concurrently', async () => {
    const customer = await prisma.customerAccount.create({
      data: {
        email: `outbox-concurrency-${randomUUID()}@example.test`,
        fullName: 'Outbox Concurrency Test',
        passwordHash: 'test-only-not-a-real-password-hash',
        status: 'PENDING',
      },
    });
    customerId = customer.id;

    const verification = await prisma.customerEmailVerification.create({
      data: {
        customerAccountId: customer.id,
        email: customer.email,
        codeHash: '0'.repeat(64),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    verificationId = verification.id;

    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify({ email: customer.email, code: '654321' }), 'utf8'),
      cipher.final(),
    ]);
    const outbox = await prisma.customerEmailOutbox.create({
      data: {
        verificationId: verification.id,
        payloadCiphertext: ciphertext,
        payloadNonce: nonce,
        payloadTag: cipher.getAuthTag(),
        status: 'PENDING',
        nextAttemptAt: new Date(Date.now() - 1_000),
      },
    });
    outboxId = outbox.id;

    await Promise.all([workerA.runOnce(), workerB.runOnce()]);

    expect(brevo.sendCustomerVerificationCode).toHaveBeenCalledTimes(1);
    expect(brevo.sendCustomerVerificationCode).toHaveBeenCalledWith(customer.email, '654321');

    const persisted = await prisma.customerEmailOutbox.findUniqueOrThrow({
      where: { id: outbox.id },
    });
    expect(persisted.status).toBe('DELIVERED');
    expect(persisted.payloadCiphertext).toBeNull();
    expect(persisted.payloadNonce).toBeNull();
    expect(persisted.payloadTag).toBeNull();
  });

  it('erases encrypted payload when recovery marks an exhausted job DEAD', async () => {
    const customer = await prisma.customerAccount.create({
      data: {
        email: `outbox-exhausted-${randomUUID()}@example.test`,
        fullName: 'Outbox Exhausted Test',
        passwordHash: 'test-only-not-a-real-password-hash',
        status: 'PENDING',
      },
    });
    customerId = customer.id;

    const verification = await prisma.customerEmailVerification.create({
      data: {
        customerAccountId: customer.id,
        email: customer.email,
        codeHash: '1'.repeat(64),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    verificationId = verification.id;

    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify({ email: customer.email, code: '987654' }), 'utf8'),
      cipher.final(),
    ]);
    const outbox = await prisma.customerEmailOutbox.create({
      data: {
        verificationId: verification.id,
        payloadCiphertext: ciphertext,
        payloadNonce: nonce,
        payloadTag: cipher.getAuthTag(),
        status: 'PENDING',
        attempts: 5,
        nextAttemptAt: new Date(Date.now() - 1_000),
      },
    });
    outboxId = outbox.id;

    await workerA.runOnce();

    const persisted = await prisma.customerEmailOutbox.findUniqueOrThrow({
      where: { id: outbox.id },
    });
    expect(persisted.status).toBe('DEAD');
    expect(persisted.payloadCiphertext).toBeNull();
    expect(persisted.payloadNonce).toBeNull();
    expect(persisted.payloadTag).toBeNull();
    expect(brevo.sendCustomerVerificationCode).not.toHaveBeenCalled();
  });

  afterEach(async () => {
    if (outboxId) await prisma.customerEmailOutbox.deleteMany({ where: { id: outboxId } });
    if (verificationId) await prisma.customerEmailVerification.deleteMany({ where: { id: verificationId } });
    if (customerId) await prisma.customerAccount.deleteMany({ where: { id: customerId } });
    outboxId = undefined;
    verificationId = undefined;
    customerId = undefined;
    brevo.sendCustomerVerificationCode.mockClear();
  });
});
