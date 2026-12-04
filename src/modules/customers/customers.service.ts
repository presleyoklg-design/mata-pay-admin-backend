import {
  ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { ConfigService } from '@nestjs/config';
import { BrevoEmailService } from '../admin-accounts/brevo-email.service';
import { PrismaService } from '../../database/prisma.service';
import { SmsAdminService } from '../sms/sms-admin.service';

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
    private readonly brevo: BrevoEmailService,
    private readonly sms: SmsAdminService,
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

  private async checkRegistrationRateLimit(email: string, ip: string): Promise<string[]> {
    const now = Date.now();
    const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
    const ids = this.registrationBucketIds(email, ip, windowStart);
    const rows = await this.prisma.customerLoginAttemptBucket.findMany({
      where: { id: { in: ids }, expiresAt: { gt: new Date(now) } },
      select: { id: true, failures: true },
    });
    if (rows.some(row =>
      (row.id === ids[0] && row.failures >= 3) ||
      (row.id === ids[1] && row.failures >= 15))) {
      throw new HttpException('Trop de demandes de création. Réessayez après la période de sécurité.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return ids;
  }

  private async recordFailure(ids: string[]): Promise<void> {
    const now = Date.now();
    const expiresAt = new Date(Math.floor(now / WINDOW_MS) * WINDOW_MS + WINDOW_MS);
    await Promise.all(ids.map(id => this.prisma.customerLoginAttemptBucket.upsert({
      where: { id },
      create: { id, failures: 1, expiresAt },
      update: { failures: { increment: 1 }, expiresAt },
    })));
    await this.prisma.customerLoginAttemptBucket.deleteMany({
      where: { expiresAt: { lt: new Date(now - WINDOW_MS) } },
    });
  }

  async register(input: { email: string; fullName: string; password: string; phone?: string }, clientIp = 'unknown') {
    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim().replace(/\s+/g, ' ');
    const registrationBuckets = await this.checkRegistrationRateLimit(email, clientIp);
    await this.recordFailure(registrationBuckets);
    const passwordHash = await this.hashPassword(input.password);
    const code = randomInt(100000, 1_000_000).toString();
    const challengeId = randomUUID();
    const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

    try {
      const customer = await this.prisma.$transaction(async tx => {
        const created = await tx.customerAccount.create({
          data: { email, fullName, phone: input.phone?.trim() || null, passwordHash, status: 'PENDING' },
          select: { id: true, email: true, fullName: true, phone: true, status: true, createdAt: true },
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
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: created.id, actorType: 'SYSTEM', action: 'CUSTOMER_ACCOUNT_REGISTERED_PENDING_VERIFICATION',
          targetAccountId: created.id, scope: 'CUSTOMER_IDENTITY', requestId: challengeId,
          reason: 'Création d’un compte client en attente de vérification de l’adresse e-mail.',
          outcome: 'SUCCESS',
        });
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

      try {
        await this.brevo.sendCustomerVerificationCode(email, code);
      } catch {
        await this.prisma.customerEmailVerification.updateMany({
          where: { id: challengeId, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        throw new HttpException(
          'Le compte est créé mais le code n’a pas pu être envoyé. Contactez l’assistance avant de recommencer.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return {
        status: 'PENDING_EMAIL_VERIFICATION' as const,
        customer,
        expiresAt: expiresAt.toISOString(),
        message: 'Un code de vérification a été envoyé à votre adresse e-mail.',
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Impossible de créer ce compte avec cette adresse e-mail.');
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
    const dailyCount = await this.prisma.customerEmailVerification.count({
      where: { customerAccountId: account.id, createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    });
    const recent = await this.prisma.customerEmailVerification.findFirst({
      where: { customerAccountId: account.id, createdAt: { gt: new Date(now.getTime() - 60 * 1000) } },
      select: { id: true },
    });
    if (dailyCount >= 5 || recent) {
      return { status: 'PENDING_IF_ACCOUNT_EXISTS' as const };
    }

    const code = randomInt(100000, 1_000_000).toString();
    const challengeId = randomUUID();
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);
    await this.prisma.$transaction(async tx => {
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
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_EMAIL_VERIFICATION_RESENT',
        targetAccountId: account.id, scope: 'CUSTOMER_IDENTITY', requestId: challengeId,
        reason: 'Nouvelle émission contrôlée d’un code de vérification client.',
        outcome: 'SUCCESS',
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    try {
      await this.brevo.sendCustomerVerificationCode(email, code);
    } catch {
      await this.prisma.customerEmailVerification.updateMany({
        where: { id: challengeId, consumedAt: null }, data: { consumedAt: new Date() },
      });
      throw new HttpException('Envoi du code indisponible. Réessayez plus tard.', HttpStatus.SERVICE_UNAVAILABLE);
    }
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


  async registerWithPhone(input: { phone: string; fullName: string; password: string; birthDate: string }, clientIp = 'unknown') {
    const phone = input.phone.trim();
    const birthDate = new Date(`${input.birthDate}T00:00:00.000Z`);
    const today = new Date();
    let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
    if (today.getUTCMonth() < birthDate.getUTCMonth() ||
      (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate())) age--;
    if (Number.isNaN(birthDate.getTime()) || age < 18 || age > 120) {
      throw new HttpException('La création d’un compte est réservée aux personnes majeures.', HttpStatus.BAD_REQUEST);
    }
    await this.sms.assertReadyToSend(phone);
    const fullName = input.fullName.trim().replace(/\s+/g, ' ');
    const registrationBuckets = await this.checkRegistrationRateLimit(phone, clientIp);
    await this.recordFailure(registrationBuckets);

    const existing = await this.prisma.customerAccount.findFirst({
      where: { phone },
      select: { id: true },
    });
    if (existing) throw new ConflictException('Impossible de créer un compte avec ce numéro.');

    const passwordHash = await this.hashPassword(input.password);
    const code = randomInt(100000, 1_000_000).toString();
    const challengeId = randomUUID();
    const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

    try {
      const customer = await this.prisma.$transaction(async tx => {
        const created = await tx.customerAccount.create({
          data: { email: null, fullName, birthDate, phone, passwordHash, status: 'PENDING' },
          select: { id: true, email: true, fullName: true, birthDate: true, phone: true, status: true, createdAt: true },
        });
        await tx.customerPhoneVerification.create({
          data: {
            id: challengeId,
            customerAccountId: created.id,
            phone,
            codeHash: this.verificationHash(created.id, phone, code),
            expiresAt,
          },
        });
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: created.id, actorType: 'SYSTEM', action: 'CUSTOMER_ACCOUNT_REGISTERED_PENDING_PHONE_VERIFICATION',
          targetAccountId: created.id, scope: 'CUSTOMER_IDENTITY', requestId: challengeId,
          reason: 'Création d’un compte client sans adresse e-mail, en attente de vérification du numéro.',
          outcome: 'SUCCESS',
        });
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

      try {
        await this.sms.sendVerificationCode(phone, code, 10);
      } catch {
        await this.prisma.customerPhoneVerification.updateMany({
          where: { id: challengeId, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        throw new HttpException(
          'Le compte est créé mais le SMS de vérification n’a pas pu être envoyé. Réessayez plus tard.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return {
        status: 'PENDING_PHONE_VERIFICATION' as const,
        customer,
        expiresAt: expiresAt.toISOString(),
        message: 'Un code de vérification a été envoyé par SMS.',
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Impossible de créer un compte avec ce numéro.');
      }
      throw error;
    }
  }

  async resendPhoneVerification(phoneInput: string) {
    const phone = phoneInput.trim();
    const account = await this.prisma.customerAccount.findFirst({
      where: { phone },
      select: { id: true, status: true, phoneVerifiedAt: true },
    });
    if (!account || !['PENDING', 'ACTIVE'].includes(account.status) || account.phoneVerifiedAt) {
      return { status: 'PENDING_IF_ACCOUNT_EXISTS' as const };
    }
    await this.sms.assertReadyToSend(phone);

    const now = new Date();
    const dailyCount = await this.prisma.customerPhoneVerification.count({
      where: { customerAccountId: account.id, createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    });
    const recent = await this.prisma.customerPhoneVerification.findFirst({
      where: { customerAccountId: account.id, createdAt: { gt: new Date(now.getTime() - 60 * 1000) } },
      select: { id: true },
    });
    if (dailyCount >= 5 || recent) return { status: 'PENDING_IF_ACCOUNT_EXISTS' as const };

    const code = randomInt(100000, 1_000_000).toString();
    const challengeId = randomUUID();
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);
    await this.prisma.$transaction(async tx => {
      await tx.customerPhoneVerification.updateMany({
        where: { customerAccountId: account.id, consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.customerPhoneVerification.create({
        data: {
          id: challengeId,
          customerAccountId: account.id,
          phone,
          codeHash: this.verificationHash(account.id, phone, code),
          expiresAt,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_PHONE_VERIFICATION_RESENT',
        targetAccountId: account.id, scope: 'CUSTOMER_IDENTITY', requestId: challengeId,
        reason: 'Nouvelle émission contrôlée d’un code de vérification SMS client.',
        outcome: 'SUCCESS',
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    try {
      await this.sms.sendVerificationCode(phone, code, 10);
    } catch {
      await this.prisma.customerPhoneVerification.updateMany({
        where: { id: challengeId, consumedAt: null }, data: { consumedAt: new Date() },
      });
      throw new HttpException('Envoi du SMS indisponible. Réessayez plus tard.', HttpStatus.SERVICE_UNAVAILABLE);
    }
    return { status: 'PENDING_IF_ACCOUNT_EXISTS' as const };
  }

  async confirmPhone(phoneInput: string, code: string) {
    const phone = phoneInput.trim();
    const now = new Date();
    const result = await this.prisma.$transaction(async tx => {
      const account = await tx.customerAccount.findFirst({
        where: { phone },
        select: { id: true, status: true, phoneVerifiedAt: true },
      });
      if (!account || !['PENDING', 'ACTIVE'].includes(account.status) || account.phoneVerifiedAt) {
        return { status: 'INVALID' as const };
      }
      const challenge = await tx.customerPhoneVerification.findFirst({
        where: {
          customerAccountId: account.id, phone, consumedAt: null,
          expiresAt: { gt: now }, attempts: { lt: MAX_VERIFICATION_ATTEMPTS },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!challenge) return { status: 'INVALID' as const };
      const changed = await tx.customerPhoneVerification.updateMany({
        where: { id: challenge.id, consumedAt: null, attempts: challenge.attempts, expiresAt: { gt: now } },
        data: { attempts: { increment: 1 } },
      });
      if (changed.count !== 1) return { status: 'INVALID' as const };

      const expected = Buffer.from(challenge.codeHash, 'hex');
      const supplied = Buffer.from(this.verificationHash(account.id, phone, code), 'hex');
      const valid = expected.length === supplied.length && timingSafeEqual(expected, supplied);
      if (!valid) {
        if (challenge.attempts + 1 >= MAX_VERIFICATION_ATTEMPTS) {
          await tx.customerPhoneVerification.updateMany({
            where: { id: challenge.id, consumedAt: null }, data: { consumedAt: now },
          });
        }
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_PHONE_VERIFICATION_DENIED',
          targetAccountId: account.id, scope: 'CUSTOMER_IDENTITY', requestId: challenge.id,
          reason: 'Code SMS incorrect ou expiré.', outcome: 'DENIED',
        });
        return { status: 'INVALID' as const };
      }

      await tx.customerPhoneVerification.update({
        where: { id: challenge.id }, data: { consumedAt: now },
      });
      const activated = await tx.customerAccount.update({
        where: { id: account.id },
        data: { status: 'ACTIVE', phoneVerifiedAt: now },
        select: { id: true, email: true, fullName: true, phone: true, status: true, phoneVerifiedAt: true },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: account.id, actorType: 'SYSTEM', action: 'CUSTOMER_PHONE_VERIFIED',
        targetAccountId: account.id, scope: 'CUSTOMER_IDENTITY', requestId: challenge.id,
        reason: 'Numéro de téléphone confirmé ; compte client activé.', outcome: 'SUCCESS',
      });
      return { status: 'VERIFIED' as const, customer: activated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.status !== 'VERIFIED') {
      throw new UnauthorizedException('Code incorrect, expiré ou déjà utilisé.');
    }
    return result;
  }

  async login(emailInput: string, password: string, clientIp = 'unknown') {
    const identifier = emailInput.trim().toLowerCase();
    const bucketIds = await this.checkRateLimit(identifier, clientIp);
    const account = identifier.startsWith('+')
      ? await this.prisma.customerAccount.findFirst({
          where: { phone: identifier },
          select: { id: true, passwordHash: true, status: true, phoneVerifiedAt: true },
        })
      : await this.prisma.customerAccount.findUnique({
          where: { email: identifier },
          select: { id: true, passwordHash: true, status: true, phoneVerifiedAt: true },
        });
    const valid = account ? await this.verifyPassword(password, account.passwordHash) : false;
    const phoneVerified = !identifier.startsWith('+') || Boolean(account?.phoneVerifiedAt);
    if (!account || !valid || account.status !== 'ACTIVE' || !phoneVerified) {
      if (!account) await this.derive(password, Buffer.alloc(16, 9));
      await this.recordFailure(bucketIds);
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
      select: { id: true, email: true, fullName: true, phone: true, status: true, createdAt: true, updatedAt: true },
    });
    if (!customer || customer.status !== 'ACTIVE') throw new UnauthorizedException('Compte client indisponible.');
    return customer;
  }

  async updateProfile(customerId: string, input: { fullName?: string; phone?: string | null }) {
    const data: { fullName?: string; phone?: string | null; phoneVerifiedAt?: Date | null } = {};
    if (input.fullName !== undefined) data.fullName = input.fullName.trim().replace(/\s+/g, ' ');
    if (input.phone !== undefined) {
      data.phone = input.phone?.trim() || null;
      data.phoneVerifiedAt = null;
    }
    if (Object.keys(data).length === 0) {
      throw new HttpException('Aucune modification valide à enregistrer.', HttpStatus.BAD_REQUEST);
    }
    return this.prisma.$transaction(async tx => {
      const current = await tx.customerAccount.findUnique({
        where: { id: customerId }, select: { id: true, status: true, email: true },
      });
      if (!current || current.status !== 'ACTIVE') {
        throw new UnauthorizedException('Compte client indisponible.');
      }
      if (input.phone === null && !current.email) {
        throw new HttpException('Un compte sans adresse e-mail doit conserver un numéro de téléphone.', HttpStatus.BAD_REQUEST);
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
