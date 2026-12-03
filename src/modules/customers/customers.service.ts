import {
  ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../../database/prisma.service';

const KEY_LENGTH = 64;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SESSION_MS = 12 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_EMAIL_FAILURES = 5;
const MAX_IP_FAILURES = 25;

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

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

  async register(input: { email: string; fullName: string; password: string; phone?: string }) {
    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim().replace(/\s+/g, ' ');
    const passwordHash = await this.hashPassword(input.password);
    try {
      const customer = await this.prisma.$transaction(async tx => {
        const created = await tx.customerAccount.create({
          data: { email, fullName, phone: input.phone?.trim() || null, passwordHash },
          select: { id: true, email: true, fullName: true, phone: true, status: true, createdAt: true },
        });
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: created.id, actorType: 'SYSTEM', action: 'CUSTOMER_ACCOUNT_REGISTERED',
          targetAccountId: created.id, scope: 'CUSTOMER_IDENTITY', requestId: randomUUID(),
          reason: 'Création d’un compte client via le parcours public.',
          outcome: 'SUCCESS',
        });
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return customer;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Impossible de créer ce compte avec cette adresse e-mail.');
      }
      throw error;
    }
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

    return { accessToken: rawToken, tokenType: 'Bearer' as const, expiresAt: expiresAt.toISOString(), sessionId: session.id };
  }

  async getProfile(customerId: string) {
    const customer = await this.prisma.customerAccount.findUnique({
      where: { id: customerId },
      select: { id: true, email: true, fullName: true, phone: true, status: true, createdAt: true, updatedAt: true },
    });
    if (!customer || customer.status !== 'ACTIVE') throw new UnauthorizedException('Compte client indisponible.');
    return customer;
  }

  async logout(customerId: string, sessionId: string): Promise<void> {
    const result = await this.prisma.customerSession.updateMany({
      where: { id: sessionId, customerAccountId: customerId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count !== 1) throw new UnauthorizedException('Session client déjà fermée ou invalide.');
  }
}
