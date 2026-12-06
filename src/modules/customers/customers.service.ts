import {
  HttpException, HttpStatus, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { CustomerGender, Prisma } from '@prisma/client';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { ConfigService } from '@nestjs/config';
import { CustomerEmailOutboxService } from './customer-email-outbox.service';
import { PrismaService } from '../../database/prisma.service';

const KEY_LENGTH = 64;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SESSION_MS = 12 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_EMAIL_FAILURES = 5;
const MAX_IP_FAILURES = 25;
const VERIFICATION_TTL_MS = 10 * 60 * 1000;
const MAX_VERIFICATION_ATTEMPTS = 5;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly outbox: CustomerEmailOutboxService,
  ) {}

  private verificationHash(accountId: string, email: string, code: string): string {
    const pepper = this.config.get<string>('EMAIL_VERIFICATION_PEPPER');
    if (!pepper || pepper.length < 32) {
      throw new HttpException('La vérification e-mail n’est pas configurée.', HttpStatus.SERVICE_UNAVAILABLE);
    }
    return createHmac('sha256', pepper).update(`${accountId}:${email}:${code}`).digest('hex');
  }

  private derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => scrypt(password, salt, KEY_LENGTH, {
      N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024,
    }, (error, key) => error ? reject(error) : resolve(key)));
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await this.derive(password, salt);
    return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('base64'), key.toString('base64')].join('$');
  }

  private async verifyPassword(password: string, encoded: string): Promise<boolean> {
    const parts = encoded.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt' ||
      Number(parts[1]) !== SCRYPT_N || Number(parts[2]) !== SCRYPT_R || Number(parts[3]) !== SCRYPT_P) return false;
    try {
      const salt = Buffer.from(parts[4], 'base64');
      const expected = Buffer.from(parts[5], 'base64');
      if (salt.length !== 16 || expected.length !== KEY_LENGTH) return false;
      return timingSafeEqual(await this.derive(password, salt), expected);
    } catch { return false; }
  }

  private bucketIds(email: string, ip: string, start: number): string[] {
    return [
      createHash('sha256').update(`customer-email:${email}:${start}`).digest('hex'),
      createHash('sha256').update(`customer-ip:${ip.trim().slice(0, 128) || 'unknown'}:${start}`).digest('hex'),
    ];
  }

  private async checkRateLimit(email: string, ip: string): Promise<string[]> {
    const now = Date.now();
    const start = Math.floor(now / WINDOW_MS) * WINDOW_MS;
    const ids = this.bucketIds(email, ip, start);
    const rows = await this.prisma.customerLoginAttemptBucket.findMany({
      where: { id: { in: ids }, expiresAt: { gt: new Date(now) } },
      select: { id: true, failures: true },
    });
    if (rows.some(row =>
      (row.id === ids[0] && row.failures >= MAX_EMAIL_FAILURES) ||
      (row.id === ids[1] && row.failures >= MAX_IP_FAILURES))) {
      throw new HttpException('Trop de tentatives. Réessayez après la période de sécurité.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return ids;
  }

  private registrationBucketIds(email: string, ip: string, windowStart: number): string[] {
    return [
      createHash('sha256').update(`customer-registration-email:${email}:${windowStart}`).digest('hex'),
      createHash('sha256').update(`customer-registration-ip:${ip.trim().slice(0, 128) || 'unknown'}:${windowStart}`).digest('hex'),
    ];
  }

  private async consumeRegistrationQuota(email: string, ip: string): Promise<void> {
    const now = Date.now();
    const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
    const expiresAt = new Date(windowStart + WINDOW_MS);
    const ids = this.registrationBucketIds(email, ip, windowStart);

    // One PostgreSQL upsert statement increments both counters atomically.
    // Concurrent requests therefore cannot all pass a separate read-then-write check.
    const rows = await this.prisma.$queryRaw<Array<{ id: string; failures: number }>>(Prisma.sql`
      INSERT INTO "customer_login_attempt_buckets"
        ("id", "failures", "expires_at", "updated_at")
      VALUES
        (${ids[0]}, 1, ${expiresAt}, CURRENT_TIMESTAMP),
        (${ids[1]}, 1, ${expiresAt}, CURRENT_TIMESTAMP)
      ON CONFLICT ("id") DO UPDATE SET
        "failures" = "customer_login_attempt_buckets"."failures" + 1,
        "expires_at" = EXCLUDED."expires_at",
        "updated_at" = CURRENT_TIMESTAMP
      RETURNING "id", "failures"
    `);

    // Reclaim expired login and registration buckets so this shared table stays bounded.
    await this.prisma.customerLoginAttemptBucket.deleteMany({
      where: { expiresAt: { lt: new Date(now) } },
    });

    if (rows.some(row =>
      (row.id === ids[0] && row.failures > 3) ||
      (row.id === ids[1] && row.failures > 15))) {
      throw new HttpException('Trop de demandes de création. Réessayez après la période de sécurité.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async withSerializationRetry<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await operation();
      } catch (error) {
        const retryable = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
        if (!retryable || attempt >= 2) throw error;
        // Retry only PostgreSQL serialization/deadlock conflicts; never retry arbitrary failures.
        await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1) + randomInt(0, 25)));
      }
    }
  }

  private async recordFailure(ids: string[]): Promise<boolean> {
    const now = Date.now();
    const expiresAt = new Date(Math.floor(now / WINDOW_MS) * WINDOW_MS + WINDOW_MS);
    // Increment both failure buckets in one PostgreSQL statement. Atomic upserts
    // prevent concurrent failed logins from overwriting or losing increments.
    const rows = await this.prisma.$queryRaw<Array<{ id: string; failures: number }>>(Prisma.sql`
      INSERT INTO "customer_login_attempt_buckets"
        ("id", "failures", "expires_at", "updated_at")
      VALUES
        (${ids[0]}, 1, ${expiresAt}, CURRENT_TIMESTAMP),
        (${ids[1]}, 1, ${expiresAt}, CURRENT_TIMESTAMP)
      ON CONFLICT ("id") DO UPDATE SET
        "failures" = "customer_login_attempt_buckets"."failures" + 1,
        "expires_at" = EXCLUDED."expires_at",
        "updated_at" = CURRENT_TIMESTAMP
      RETURNING "id", "failures"
    `);
    await this.prisma.customerLoginAttemptBucket.deleteMany({
      where: { expiresAt: { lt: new Date(now - WINDOW_MS) } },
    });
    return rows.some(row =>
      (row.id === ids[0] && row.failures > MAX_EMAIL_FAILURES) ||
      (row.id === ids[1] && row.failures > MAX_IP_FAILURES));
  }

  async register(input: {
    email: string;
    fullName: string;
    password: string;
    phone?: string;
    birthDate: string;
    birthPlace: string;
    gender: CustomerGender;
    country: string;
    city: string;
    district?: string;
    neighborhood?: string;
  }, clientIp = 'unknown') {
    const birthDateInput = input.birthDate;
    const birthDate = new Date(`${birthDateInput}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateInput) ||
      !Number.isFinite(birthDate.getTime()) ||
      birthDate.toISOString().slice(0, 10) !== birthDateInput ||
      birthDate.getTime() > Date.now()) {
      throw new HttpException('Date de naissance invalide.', HttpStatus.BAD_REQUEST);
    }
    const today = new Date();
    let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
    if (today.getUTCMonth() < birthDate.getUTCMonth() ||
      (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate())) age--;
    if (age < 18 || age > 120) {
      throw new HttpException('La création d’un compte est réservée aux personnes majeures.', HttpStatus.BAD_REQUEST);
    }

    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim().replace(/\s+/g, ' ');
    await this.consumeRegistrationQuota(email, clientIp);
    const passwordHash = await this.hashPassword(input.password);
    const code = randomInt(100000, 1_000_000).toString();
    const challengeId = randomUUID();
    const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

    try {
      await this.prisma.$transaction(async tx => {
        const created = await tx.customerAccount.create({
          data: {
            email,
            fullName,
            phone: input.phone?.trim() || null,
            passwordHash,
            status: 'PENDING',
            birthDate,
            birthPlace: input.birthPlace.trim(),
            gender: input.gender,
            country: input.country.trim(),
            city: input.city.trim(),
            district: input.district?.trim() || null,
            neighborhood: input.neighborhood?.trim() || null,
          },
          select: {
            id: true, email: true, fullName: true, phone: true, status: true, createdAt: true,
            birthDate: true, birthPlace: true, gender: true, country: true, city: true,
            district: true, neighborhood: true,
          },
        });
        await tx.customerEmailVerification.create({
          data: {
            id: challengeId,
            customerAccountId: created.id,
            email,
            codeHash: this.verificationHash(created.id, email, code),
            expiresAt,
          },
        });
        await this.outbox.enqueue(tx, challengeId, email, code);
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: created.id, actorType: 'SYSTEM', action: 'CUSTOMER_ACCOUNT_REGISTERED_PENDING_VERIFICATION',
          targetAccountId: created.id, scope: 'CUSTOMER_IDENTITY', requestId: challengeId,
          reason: 'Création d’un compte client en attente de vérification de l’adresse e-mail.',
          outcome: 'SUCCESS',
        });
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

      return {
        status: 'REQUEST_ACCEPTED' as const,
        message: 'Si cette adresse peut recevoir un code, les instructions nécessaires seront envoyées. Si vous avez déjà un compte, utilisez « Se connecter ».',
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return {
          status: 'REQUEST_ACCEPTED' as const,
          message: 'Si cette adresse peut recevoir un code, les instructions nécessaires seront envoyées. Si vous avez déjà un compte, utilisez « Se connecter ».',
        };
      }
      throw error;
    }
  }

  async resendVerification(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const account = await this.prisma.customerAccount.findUnique({
      where: { email }, select: { id: true, status: true },
    });
    // Same public response whether or not the address belongs to a pending account.
    if (!account || account.status !== 'PENDING') {
      return { status: 'PENDING_IF_ACCOUNT_EXISTS' as const };
    }
    const now = new Date();
    const code = randomInt(100000, 1_000_000).toString();
    const challengeId = randomUUID();
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);
    const allowed = await this.withSerializationRetry(() => this.prisma.$transaction(async tx => {
      // Serialize resend decisions per account so concurrent requests cannot bypass quotas.
      await tx.$queryRaw(Prisma.sql`
        SELECT pg_advisory_xact_lock(hashtextextended(${account.id}, 0))
      `);

      const dailyCount = await tx.customerEmailVerification.count({
        where: {
          customerAccountId: account.id,
          createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        },
      });
      // Keep the cooldown while a message is queued, processing, or recently delivered.
      // Terminal delivery failures/cancellations do not block an immediate replacement.
      const recent = await tx.customerEmailVerification.findFirst({
        where: {
          customerAccountId: account.id,
          consumedAt: null,
          createdAt: { gt: new Date(now.getTime() - 60 * 1000) },
          OR: [
            { outboxJob: { is: null } },
            { outboxJob: { is: { status: { notIn: ['DEAD', 'CANCELLED'] } } } },
          ],
        },
        select: { id: true },
      });
      if (dailyCount >= 5 || recent) return false;

      await tx.customerEmailVerification.updateMany({
        where: { customerAccountId: account.id, consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.customerEmailVerification.create({
        data: {
          id: challengeId, customerAccountId: account.id, email,
          codeHash: this.verificationHash(account.id, email, code), expiresAt,
        },
      });
      await this.outbox.enqueue(tx, challengeId, email, code);
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_EMAIL_VERIFICATION_RESENT',
        targetAccountId: account.id, scope: 'CUSTOMER_IDENTITY', requestId: challengeId,
        reason: 'Nouvelle émission contrôlée d’un code de vérification client.',
        outcome: 'SUCCESS',
      });
      return true;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));

    if (!allowed) return { status: 'PENDING_IF_ACCOUNT_EXISTS' as const };

    return { status: 'PENDING_IF_ACCOUNT_EXISTS' as const };
  }

  async confirmEmail(emailInput: string, code: string) {
    const email = emailInput.trim().toLowerCase();
    const now = new Date();
    const result = await this.prisma.$transaction(async tx => {
      const account = await tx.customerAccount.findUnique({
        where: { email },
        select: { id: true, status: true, emailVerifiedAt: true },
      });
      if (!account || account.status !== 'PENDING' || account.emailVerifiedAt) {
        return { status: 'INVALID' as const };
      }
      const challenge = await tx.customerEmailVerification.findFirst({
        where: {
          customerAccountId: account.id, email, consumedAt: null,
          expiresAt: { gt: now }, attempts: { lt: MAX_VERIFICATION_ATTEMPTS },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!challenge) return { status: 'INVALID' as const };
      const changed = await tx.customerEmailVerification.updateMany({
        where: { id: challenge.id, consumedAt: null, attempts: challenge.attempts, expiresAt: { gt: now } },
        data: { attempts: { increment: 1 } },
      });
      if (changed.count !== 1) return { status: 'INVALID' as const };

      const expected = Buffer.from(challenge.codeHash, 'hex');
      const supplied = Buffer.from(this.verificationHash(account.id, email, code), 'hex');
      const valid = expected.length === supplied.length && timingSafeEqual(expected, supplied);
      if (!valid) {
        if (challenge.attempts + 1 >= MAX_VERIFICATION_ATTEMPTS) {
          await tx.customerEmailVerification.updateMany({
            where: { id: challenge.id, consumedAt: null }, data: { consumedAt: now },
          });
        }
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_EMAIL_VERIFICATION_DENIED',
          targetAccountId: account.id, scope: 'CUSTOMER_IDENTITY', requestId: challenge.id,
          reason: 'Code de vérification incorrect ou expiré.', outcome: 'DENIED',
        });
        return { status: 'INVALID' as const };
      }

      await tx.customerEmailVerification.update({
        where: { id: challenge.id }, data: { consumedAt: now },
      });
      const activated = await tx.customerAccount.update({
        where: { id: account.id },
        data: { status: 'ACTIVE', emailVerifiedAt: now },
        select: { id: true, email: true, fullName: true, phone: true, status: true, emailVerifiedAt: true },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_EMAIL_VERIFIED',
        targetAccountId: account.id, scope: 'CUSTOMER_IDENTITY', requestId: challenge.id,
        reason: 'Adresse e-mail confirmée ; compte client activé.', outcome: 'SUCCESS',
      });
      return { status: 'VERIFIED' as const, customer: activated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.status !== 'VERIFIED') {
      throw new UnauthorizedException('Code incorrect, expiré ou déjà utilisé.');
    }
    return result;
  }

  async login(emailInput: string, password: string, clientIp = 'unknown') {
    const email = emailInput.trim().toLowerCase();
    const bucketIds = await this.checkRateLimit(email, clientIp);
    const account = await this.prisma.customerAccount.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, status: true },
    });
    const valid = account ? await this.verifyPassword(password, account.passwordHash) : false;
    if (!account || !valid || account.status !== 'ACTIVE') {
      if (!account) await this.derive(password, Buffer.alloc(16, 9));
      const rateLimited = await this.recordFailure(bucketIds);
      if (rateLimited) {
        throw new HttpException('Trop de tentatives. Réessayez après la période de sécurité.', HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new UnauthorizedException('Identifiants incorrects ou compte indisponible.');
    }

    const rawToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_MS);
    const session = await this.prisma.$transaction(async tx => {
      const created = await tx.customerSession.create({
        data: {
          customerAccountId: account.id,
          tokenHash: createHash('sha256').update(rawToken).digest('hex'),
          expiresAt,
        },
        select: { id: true },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_LOGIN_SUCCESS',
        targetAccountId: account.id, scope: 'CUSTOMER_AUTHENTICATION', requestId: randomUUID(),
        reason: 'Ouverture de session client réussie.', outcome: 'SUCCESS',
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return { accessToken: rawToken, tokenType: 'Bearer' as const, expiresAt: expiresAt.toISOString() };
  }

  async getProfile(customerId: string) {
    const customer = await this.prisma.customerAccount.findUnique({
      where: { id: customerId },
      select: { id: true, email: true, fullName: true, phone: true, birthDate: true, birthPlace: true, gender: true, country: true, city: true, district: true, neighborhood: true, status: true, createdAt: true, updatedAt: true },
    });
    if (!customer || customer.status !== 'ACTIVE') throw new UnauthorizedException('Compte client indisponible.');
    return customer;
  }

  async updateProfile(customerId: string, input: { fullName?: string; phone?: string | null }) {
    const data: { fullName?: string; phone?: string | null } = {};
    if (input.fullName !== undefined) data.fullName = input.fullName.trim().replace(/\s+/g, ' ');
    if (input.phone !== undefined) data.phone = input.phone?.trim() || null;
    if (Object.keys(data).length === 0) {
      throw new HttpException('Aucune modification valide à enregistrer.', HttpStatus.BAD_REQUEST);
    }
    return this.prisma.$transaction(async tx => {
      const current = await tx.customerAccount.findUnique({
        where: { id: customerId }, select: { id: true, status: true },
      });
      if (!current || current.status !== 'ACTIVE') {
        throw new UnauthorizedException('Compte client indisponible.');
      }
      const updated = await tx.customerAccount.update({
        where: { id: customerId }, data,
        select: { id: true, email: true, fullName: true, phone: true, status: true, emailVerifiedAt: true, updatedAt: true },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: customerId, actorType: 'SYSTEM', action: 'CUSTOMER_PROFILE_UPDATED',
        targetAccountId: customerId, scope: 'CUSTOMER_IDENTITY', requestId: randomUUID(),
        reason: 'Mise à jour par le titulaire de ses propres informations de profil.',
        outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async logout(customerId: string, sessionId: string): Promise<void> {
    const result = await this.prisma.customerSession.updateMany({
      where: { id: sessionId, customerAccountId: customerId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count !== 1) throw new UnauthorizedException('Session client déjà fermée ou invalide.');
  }
}
