import {
  BadRequestException, ConflictException, HttpException, HttpStatus,
  Injectable, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual,
} from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { RegisterCustomerDto } from './dto/register-customer.dto';

const PASSWORD_KEY_LENGTH = 64;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const MAX_DAILY_CODES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      scrypt(password, salt, PASSWORD_KEY_LENGTH, {
        N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024,
      }, (error, key) => error ? reject(error) : resolve(key));
    });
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
      if (salt.length !== 16 || expected.length !== PASSWORD_KEY_LENGTH) return false;
      return timingSafeEqual(await this.derive(password, salt), expected);
    } catch { return false; }
  }

  private verificationHash(customerId: string, email: string, code: string): string {
    const pepper = this.config.get<string>('CUSTOMER_EMAIL_VERIFICATION_PEPPER');
    if (!pepper || pepper.length < 32) {
      throw new ServiceUnavailableException('La vérification e-mail n’est pas configurée.');
    }
    return createHmac('sha256', pepper).update(customerId + ':' + email + ':' + code).digest('hex');
  }

  private isAdult(dateValue: string): boolean {
    const birth = new Date(dateValue + 'T00:00:00.000Z');
    if (Number.isNaN(birth.getTime()) || birth.getTime() >= Date.now()) return false;
    const now = new Date();
    let age = now.getUTCFullYear() - birth.getUTCFullYear();
    if (now.getUTCMonth() < birth.getUTCMonth() ||
      (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate())) age--;
    return age >= 18 && age <= 120;
  }

  private bucketIds(identifier: string, ip: string, windowStart: number): string[] {
    const normalizedIp = ip.trim().slice(0, 128) || 'unknown';
    return [
      createHash('sha256').update('customer-identifier:' + identifier + ':' + windowStart).digest('hex'),
      createHash('sha256').update('customer-ip:' + normalizedIp + ':' + windowStart).digest('hex'),
    ];
  }

  private async enforceLoginLimit(identifier: string, ip: string): Promise<void> {
    const now = Date.now();
    const start = Math.floor(now / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS;
    const ids = this.bucketIds(identifier, ip, start);
    const buckets = await this.prisma.loginAttemptBucket.findMany({
      where: { id: { in: ids }, expiresAt: { gt: new Date(now) } },
      select: { id: true, failures: true },
    });
    if (buckets.some((b) => b.failures >= MAX_LOGIN_FAILURES)) {
      throw new HttpException('Trop de tentatives. Réessayez après la période de sécurité.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async recordLoginFailure(identifier: string, ip: string): Promise<void> {
    const now = Date.now();
    const start = Math.floor(now / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS;
    const expiresAt = new Date(start + LOGIN_WINDOW_MS);
    const ids = this.bucketIds(identifier, ip, start);
    await Promise.all(ids.map((id) => this.prisma.loginAttemptBucket.upsert({
      where: { id },
      create: { id, failures: 1, expiresAt },
      update: { failures: { increment: 1 }, expiresAt },
    })));
    await this.prisma.loginAttemptBucket.deleteMany({ where: { expiresAt: { lt: new Date(now - LOGIN_WINDOW_MS) } } });
  }

  private async sendVerification(customerId: string, email: string, fullName: string) {
    const apiKey = this.config.get<string>('BREVO_API_KEY');
    const senderEmail = this.config.get<string>('BREVO_SENDER_EMAIL');
    const senderName = this.config.get<string>('CUSTOMER_BREVO_SENDER_NAME') || 'MATA-PAY';
    if (!apiKey || !senderEmail || !/^\S+@\S+\.\S+$/.test(senderEmail)) {
      throw new ServiceUnavailableException('Le service e-mail MATA-PAY n’est pas configuré.');
    }

    const now = new Date();
    const count = await this.prisma.customerEmailVerification.count({
      where: { customerId, createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    });
    if (count >= MAX_DAILY_CODES) throw new HttpException('Limite quotidienne de codes atteinte.', HttpStatus.TOO_MANY_REQUESTS);
    const recent = await this.prisma.customerEmailVerification.findFirst({
      where: { customerId, createdAt: { gt: new Date(now.getTime() - RESEND_COOLDOWN_MS) } },
      select: { id: true },
    });
    if (recent) throw new HttpException('Veuillez patienter avant de demander un nouveau code.', HttpStatus.TOO_MANY_REQUESTS);

    const code = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
    const hash = this.verificationHash(customerId, email, code);
    const challenge = await this.prisma.$transaction(async (tx) => {
      await tx.customerEmailVerification.updateMany({
        where: { customerId, consumedAt: null },
        data: { consumedAt: now },
      });
      return tx.customerEmailVerification.create({
        data: { customerId, email, codeHash: hash, expiresAt },
      });
    });

    let response: Response;
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': apiKey },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email, name: fullName }],
          subject: 'Confirmez votre adresse e-mail — MATA-PAY',
          textContent: 'Bonjour ' + fullName + ', votre code de vérification MATA-PAY est : ' + code +
            '. Il expire dans 10 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.',
        }),
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      await this.prisma.customerEmailVerification.updateMany({
        where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() },
      });
      throw new ServiceUnavailableException('L’envoi du code e-mail est temporairement indisponible.');
    }
    if (!response.ok) {
      await this.prisma.customerEmailVerification.updateMany({
        where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() },
      });
      throw new ServiceUnavailableException('Le fournisseur e-mail n’a pas accepté l’envoi.');
    }
    const payload = await response.json().catch(() => null) as { messageId?: unknown } | null;
    if (!payload || typeof payload.messageId !== 'string') {
      await this.prisma.customerEmailVerification.updateMany({
        where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() },
      });
      throw new ServiceUnavailableException('Réponse du fournisseur e-mail invalide.');
    }
    return expiresAt;
  }

  async register(input: RegisterCustomerDto, ip: string) {
    const email = input.email.trim().toLowerCase();
    const phone = input.phone.trim();
    if (!this.isAdult(input.birthDate)) {
      throw new BadRequestException('La création d’un compte MATA-PAY est réservée aux personnes majeures.');
    }
    const existing = await this.prisma.customerAccount.findFirst({
      where: { OR: [{ email }, { phone }] }, select: { id: true },
    });
    if (existing) throw new ConflictException('Un compte existe déjà avec cette adresse e-mail ou ce numéro.');
    const passwordHash = await this.hashPassword(input.password);
    let customer;
    try {
      customer = await this.prisma.customerAccount.create({
        data: {
          fullName: input.fullName.trim().replace(/\s+/g, ' '),
          email, phone, passwordHash, status: 'PENDING',
          birthDate: new Date(input.birthDate + 'T00:00:00.000Z'),
          birthPlace: input.birthPlace?.trim(), gender: input.gender?.trim(),
          country: input.country?.trim(), city: input.city?.trim(),
          district: input.district?.trim(), neighborhood: input.neighborhood?.trim(),
        },
        select: { id: true, fullName: true, email: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Un compte existe déjà avec ces informations.');
      }
      throw error;
    }
    try {
      const expiresAt = await this.sendVerification(customer.id, email, customer.fullName);
      return { customer: { id: customer.id, fullName: customer.fullName }, status: 'PENDING', expiresAt: expiresAt.toISOString() };
    } catch (error) {
      // Keep the pending account so that the user can safely request a resend later.
      throw error;
    }
  }

  async verifyEmail(rawEmail: string, code: string, _ip: string) {
    const email = rawEmail.trim().toLowerCase();
    const customer = await this.prisma.customerAccount.findUnique({ where: { email } });
    if (!customer || customer.status !== 'PENDING') {
      throw new BadRequestException('Code incorrect, expiré ou déjà utilisé.');
    }
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.customerEmailVerification.findFirst({
        where: { customerId: customer.id, email, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: MAX_CODE_ATTEMPTS } },
        orderBy: { createdAt: 'desc' },
      });
      if (!challenge) return false;
      const changed = await tx.customerEmailVerification.updateMany({
        where: { id: challenge.id, consumedAt: null, attempts: challenge.attempts, expiresAt: { gt: now } },
        data: { attempts: { increment: 1 } },
      });
      if (changed.count !== 1) return false;
      const expected = Buffer.from(challenge.codeHash, 'hex');
      const supplied = Buffer.from(this.verificationHash(customer.id, email, code), 'hex');
      const valid = expected.length === supplied.length && timingSafeEqual(expected, supplied);
      if (!valid) {
        if (challenge.attempts + 1 >= MAX_CODE_ATTEMPTS) {
          await tx.customerEmailVerification.updateMany({ where: { id: challenge.id, consumedAt: null }, data: { consumedAt: now } });
        }
        return false;
      }
      await tx.customerEmailVerification.update({ where: { id: challenge.id }, data: { consumedAt: now } });
      await tx.customerAccount.update({
        where: { id: customer.id },
        data: { status: 'ACTIVE', emailVerifiedAt: now },
      });
      return true;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (!result) throw new BadRequestException('Code incorrect, expiré ou déjà utilisé.');
    return { status: 'VERIFIED', message: 'Adresse e-mail confirmée. Vous pouvez maintenant vous connecter.' };
  }

  async resendVerification(rawEmail: string, _ip: string) {
    const email = rawEmail.trim().toLowerCase();
    const customer = await this.prisma.customerAccount.findUnique({ where: { email } });
    // Keep the response identical whether or not the address is registered.
    if (customer && customer.status === 'PENDING') {
      await this.sendVerification(customer.id, customer.email, customer.fullName);
    }
    return { status: 'ACCEPTED', message: 'Si un compte est en attente pour cette adresse, un nouveau code a été demandé.' };
  }

  async login(rawEmail: string, password: string, ip: string) {
    const email = rawEmail.trim().toLowerCase();
    await this.enforceLoginLimit(email, ip);
    const customer = await this.prisma.customerAccount.findUnique({ where: { email } });
    if (!customer) {
      await this.derive(password, Buffer.alloc(16, 9));
      await this.recordLoginFailure(email, ip);
      throw new UnauthorizedException('Identifiants incorrects ou compte indisponible.');
    }
    const valid = await this.verifyPassword(password, customer.passwordHash);
    if (!valid || customer.status !== 'ACTIVE' || !customer.emailVerifiedAt) {
      await this.recordLoginFailure(email, ip);
      throw new UnauthorizedException('Identifiants incorrects ou compte indisponible.');
    }
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
    await this.prisma.customerSession.create({
      data: { customerId: customer.id, tokenHash, expiresAt },
    });
    return { accessToken: rawToken, tokenType: 'Bearer', expiresAt: expiresAt.toISOString() };
  }

  async authenticateToken(rawToken: string) {
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(rawToken)) return null;
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const session = await this.prisma.customerSession.findUnique({
      where: { tokenHash },
      include: { customer: { select: { id: true, status: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() ||
      session.customer.status !== 'ACTIVE') return null;
    return { customerId: session.customerId, sessionId: session.id };
  }

  async getProfile(customerId: string) {
    const customer = await this.prisma.customerAccount.findUnique({
      where: { id: customerId },
      select: {
        fullName: true, email: true, phone: true, status: true, birthDate: true,
        birthPlace: true, gender: true, country: true, city: true, district: true, neighborhood: true,
      },
    });
    if (!customer || customer.status !== 'ACTIVE') throw new UnauthorizedException('Compte client indisponible.');
    return { ...customer, birthDate: customer.birthDate?.toISOString().slice(0, 10) ?? null };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.customerSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
