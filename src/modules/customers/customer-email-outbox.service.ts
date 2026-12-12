import {
  Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createCipheriv, createDecipheriv, randomBytes, randomInt } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { BrevoEmailService } from '../admin-accounts/brevo-email.service';

type ClaimedEmail = {
  id: string;
  verification_id: string;
  payload_ciphertext: Buffer;
  payload_nonce: Buffer;
  payload_tag: Buffer;
  attempts: number;
};

type EmailPayload = { email: string; code: string };

const POLL_INTERVAL_MS = 5_000;
const BATCH_SIZE = 5;
const MAX_ATTEMPTS = 5;

@Injectable()
export class CustomerEmailOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CustomerEmailOutboxService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly brevo: BrevoEmailService,
  ) {}

  private encryptionKey(): Buffer {
    const encoded = this.config.get<string>('CUSTOMER_EMAIL_OUTBOX_KEY');
    if (!encoded || !/^[a-fA-F0-9]{64}$/.test(encoded)) {
      throw new ServiceUnavailableException('Le chiffrement de la file e-mail n’est pas configuré.');
    }
    return Buffer.from(encoded, 'hex');
  }

  private encrypt(payload: EmailPayload): { ciphertext: Buffer; nonce: Buffer; tag: Buffer } {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), nonce);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(payload), 'utf8'),
      cipher.final(),
    ]);
    return { ciphertext, nonce, tag: cipher.getAuthTag() };
  }

  private decrypt(row: ClaimedEmail): EmailPayload {
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), row.payload_nonce);
    decipher.setAuthTag(row.payload_tag);
    const plaintext = Buffer.concat([
      decipher.update(row.payload_ciphertext),
      decipher.final(),
    ]).toString('utf8');
    const value = JSON.parse(plaintext) as Partial<EmailPayload>;
    if (typeof value.email !== 'string' || typeof value.code !== 'string' ||
      !/^\d{6}$/.test(value.code)) {
      throw new Error('INVALID_OUTBOX_PAYLOAD');
    }
    return { email: value.email, code: value.code };
  }

  async enqueue(
    tx: Prisma.TransactionClient,
    verificationId: string,
    recipientEmail: string,
    code: string,
  ): Promise<void> {
    const encrypted = this.encrypt({ email: recipientEmail, code });
    await tx.customerEmailOutbox.create({
      data: {
        verificationId,
        payloadCiphertext: Uint8Array.from(encrypted.ciphertext),
        payloadNonce: Uint8Array.from(encrypted.nonce),
        payloadTag: Uint8Array.from(encrypted.tag),
        status: 'ADMIN_PENDING',
        nextAttemptAt: null,
      },
    });
  }


  /**
   * Returns active verification codes only to the separately permission-guarded
   * ADMIN controller. Codes remain encrypted at rest and are never logged.
   */
  async listPendingForAdmin(limit = 50): Promise<Array<{
    verificationId: string;
    customerAccountId: string;
    fullName: string;
    createdAt: Date;
    email: string;
    code: string;
    expiresAt: Date;
  }>> {
    const now = new Date();
    const expired = await this.prisma.customerEmailOutbox.findMany({
      where: {
        status: 'ADMIN_PENDING',
        verification: {
          is: {
            OR: [{ expiresAt: { lte: now } }, { consumedAt: { not: null } }],
          },
        },
      },
      select: { id: true },
    });
    if (expired.length) {
      await this.prisma.customerEmailOutbox.updateMany({
        where: { id: { in: expired.map((row) => row.id) }, status: 'ADMIN_PENDING' },
        data: {
          status: 'CANCELLED',
          payloadCiphertext: null,
          payloadNonce: null,
          payloadTag: null,
          nextAttemptAt: null,
          lastErrorCategory: 'CHALLENGE_EXPIRED_OR_USED',
        },
      });
    }

    const rows = await this.prisma.customerEmailOutbox.findMany({
      where: {
        status: 'ADMIN_PENDING',
        verification: {
          is: { expiresAt: { gt: now }, consumedAt: null },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: Math.min(Math.max(limit, 1), 50),
      select: {
        id: true,
        verificationId: true,
        payloadCiphertext: true,
        payloadNonce: true,
        payloadTag: true,
        attempts: true,
        verification: {
          select: {
            email: true,
            expiresAt: true,
            customerAccount: {
              select: { id: true, fullName: true, createdAt: true },
            },
          },
        },
      },
    });

    return rows.map((row) => {
      if (!row.payloadCiphertext || !row.payloadNonce || !row.payloadTag) {
        throw new Error('CUSTOMER_VERIFICATION_PAYLOAD_UNAVAILABLE');
      }
      const payload = this.decrypt({
        id: row.id,
        verification_id: row.verificationId,
        payload_ciphertext: Buffer.from(row.payloadCiphertext),
        payload_nonce: Buffer.from(row.payloadNonce),
        payload_tag: Buffer.from(row.payloadTag),
        attempts: row.attempts,
      });
      return {
        verificationId: row.verificationId,
        customerAccountId: row.verification.customerAccount.id,
        fullName: row.verification.customerAccount.fullName,
        createdAt: row.verification.customerAccount.createdAt,
        email: row.verification.email,
        code: payload.code,
        expiresAt: row.verification.expiresAt,
      };
    });
  }

  onModuleInit(): void {
    if (this.config.get<string>('CUSTOMER_EMAIL_OUTBOX_ENABLED') !== 'true') {
      this.logger.log('Traitement de la file e-mail client désactivé par configuration.');
      return;
    }
    // Validate the key before scheduling work. No email is sent during startup.
    try {
      this.encryptionKey();
    } catch {
      this.logger.error('File e-mail client non démarrée : clé de chiffrement absente ou invalide.');
      return;
    }
    this.stopped = false;
    this.schedule(0);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(delay = POLL_INTERVAL_MS): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.tick(), delay);
  }

  private async tick(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      await this.runOnce();
    } catch {
      this.logger.error('Échec du cycle de traitement de la file e-mail client.');
    } finally {
      this.running = false;
      this.schedule();
    }
  }

  /** Public for deterministic unit tests; never called by an HTTP route. */
  async runOnce(): Promise<void> {
    const rows = await this.prisma.$queryRaw<ClaimedEmail[]>(Prisma.sql`
      WITH exhausted AS (
        UPDATE customer_email_outbox
        SET status = 'DEAD',
            processing_started_at = NULL,
            next_attempt_at = NULL,
            last_error_category = 'MAX_ATTEMPTS_REACHED',
            payload_ciphertext = NULL,
            payload_nonce = NULL,
            payload_tag = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE attempts >= ${MAX_ATTEMPTS}
          AND (
            (status = 'PENDING' AND next_attempt_at <= CURRENT_TIMESTAMP)
            OR
            (status = 'PROCESSING' AND processing_started_at < CURRENT_TIMESTAMP - INTERVAL '2 minutes')
          )
        RETURNING id
      ),
      candidates AS (
        SELECT id
        FROM customer_email_outbox
        WHERE attempts < ${MAX_ATTEMPTS}
          AND (
            (status = 'PENDING' AND next_attempt_at <= CURRENT_TIMESTAMP)
            OR
            (status = 'PROCESSING' AND processing_started_at < CURRENT_TIMESTAMP - INTERVAL '2 minutes')
          )
        ORDER BY created_at
        FOR UPDATE SKIP LOCKED
        LIMIT ${BATCH_SIZE}
      )
      UPDATE customer_email_outbox AS jobs
      SET status = 'PROCESSING',
          attempts = jobs.attempts + 1,
          processing_started_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      FROM candidates
      WHERE jobs.id = candidates.id
      RETURNING jobs.id, jobs.verification_id,
        jobs.payload_ciphertext, jobs.payload_nonce, jobs.payload_tag, jobs.attempts
    `);

    for (const row of rows) await this.deliver(row);
  }

  private async deliver(row: ClaimedEmail): Promise<void> {
    try {
      const challenge = await this.prisma.customerEmailVerification.findUnique({
        where: { id: row.verification_id },
        select: { consumedAt: true, expiresAt: true },
      });
      if (!challenge || challenge.consumedAt || challenge.expiresAt <= new Date()) {
        await this.prisma.customerEmailOutbox.updateMany({
          where: { id: row.id, status: 'PROCESSING' },
          data: {
            status: 'CANCELLED',
            processingStartedAt: null,
            lastErrorCategory: 'CHALLENGE_EXPIRED_OR_USED',
            payloadCiphertext: null,
            payloadNonce: null,
            payloadTag: null,
          },
        });
        return;
      }

      const payload = this.decrypt(row);
      const providerMessageId = await this.brevo.sendCustomerVerificationCode(payload.email, payload.code);
      await this.prisma.customerEmailOutbox.updateMany({
        where: { id: row.id, status: 'PROCESSING' },
        data: {
          status: 'DELIVERED',
          deliveredAt: new Date(),
          providerMessageId,
          processingStartedAt: null,
          lastErrorCategory: null,
          payloadCiphertext: null,
          payloadNonce: null,
          payloadTag: null,
        },
      });
    } catch (error) {
      const terminal = row.attempts >= MAX_ATTEMPTS;
      const baseDelayMs = Math.min(30 * 60_000, 30_000 * (2 ** Math.max(0, row.attempts - 1)));
      const delayMs = Math.round(baseDelayMs * (randomInt(800, 1201) / 1000));
      await this.prisma.customerEmailOutbox.updateMany({
        where: { id: row.id, status: 'PROCESSING' },
        data: {
          status: terminal ? 'DEAD' : 'PENDING',
          nextAttemptAt: terminal ? null : new Date(Date.now() + delayMs),
          processingStartedAt: null,
          lastErrorCategory: error instanceof Error && error.message === 'INVALID_OUTBOX_PAYLOAD'
            ? 'PAYLOAD_INVALID'
            : 'PROVIDER_OR_DECRYPTION_FAILURE',
          ...(terminal ? {
            payloadCiphertext: null,
            payloadNonce: null,
            payloadTag: null,
          } : {}),
        },
      });
      if (terminal) this.logger.error('Un message de vérification client a atteint sa limite de tentatives.');
    }
  }
}
