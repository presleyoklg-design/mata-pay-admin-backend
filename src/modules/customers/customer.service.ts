import { ConflictException, Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual, randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';

const PASSWORD_KEY_LENGTH = 64;
const SESSION_MS = 12 * 60 * 60 * 1000;
const VERIFY_MS = 10 * 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;

type CustomerPrincipal = { customerAccountId: string; sessionId: string };

@Injectable()
export class CustomerService {
  constructor(private readonly prisma: PrismaService) {}

  private derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => scrypt(password, salt, PASSWORD_KEY_LENGTH,
      { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key)));
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await this.derive(password, salt);
    return ['scrypt', salt.toString('base64'), key.toString('base64')].join('$');
  }

  private async verifyPassword(password: string, encoded: string): Promise<boolean> {
    const [scheme, saltText, keyText] = encoded.split('$');
    if (scheme !== 'scrypt' || !saltText || !keyText) return false;
    try {
      const salt = Buffer.from(saltText, 'base64');
      const expected = Buffer.from(keyText, 'base64');
      if (salt.length !== 16 || expected.length !== PASSWORD_KEY_LENGTH) return false;
      return timingSafeEqual(await this.derive(password, salt), expected);
    } catch { return false; }
  }

  async register(input: {
    phoneNumber: string; email: string; password: string;
    surname: string; firstNames: string; profileType: 'MAN' | 'WOMAN' | 'BUSINESS';
    birthDate?: string; country: string; city: string; district?: string; neighborhood?: string;
  }) {
    const phoneNumber = input.phoneNumber.trim();
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.customerAccount.findFirst({
      where: { OR: [{ phoneNumber }, { email }] }, select: { id: true },
    });
    if (existing) throw new ConflictException('Ce numéro ou cette adresse e-mail est déjà utilisé.');

    const account = await this.prisma.customerAccount.create({
      data: {
        phoneNumber, email, passwordHash: await this.hashPassword(input.password),
        surname: input.surname.trim(), firstNames: input.firstNames.trim(),
        profileType: input.profileType,
        birthDate: input.birthDate ? new Date(input.birthDate) : null,
        country: input.country.trim(), city: input.city.trim(),
        district: input.district?.trim() || null,
        neighborhood: input.neighborhood?.trim() || null,
      },
      select: { id: true, status: true },
    });
    const verification: Array<{ verificationId: string; channel: 'PHONE' | 'EMAIL'; code?: string }> = [];
    for (const channel of ['PHONE', 'EMAIL'] as const) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const challenge = await this.prisma.customerVerification.create({
        data: {
          customerAccountId: account.id, channel,
          tokenHash: createHash('sha256').update(code).digest('hex'),
          expiresAt: new Date(Date.now() + VERIFY_MS),
        },
        select: { id: true },
      });
      verification.push({
        verificationId: challenge.id,
        channel,
        ...(process.env.NODE_ENV === 'production' ? {} : { code }),
      });
    }
    return {
      customerId: account.id,
      status: account.status,
      verification,
      deliveryMode: process.env.NODE_ENV === 'production' ? 'NOT_CONFIGURED' : 'DEVELOPMENT_ONLY',
      message: process.env.NODE_ENV === 'production'
        ? 'Compte créé en attente : la livraison SMS et e-mail doit être configurée.'
        : 'Codes de test réservés au développement. Aucun SMS ni e-mail réel n’a été envoyé.',
    };
  }

  async verify(verificationId: string, channel: 'PHONE' | 'EMAIL', code: string) {
    const now = new Date();
    const attempt = await this.prisma.customerVerification.updateMany({
      where: { id: verificationId, channel, status: 'PENDING', expiresAt: { gt: now }, attempts: { lt: MAX_VERIFY_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (attempt.count !== 1) throw new BadRequestException('Code invalide, expiré ou nombre maximal de tentatives atteint.');
    const challenge = await this.prisma.customerVerification.findUnique({ where: { id: verificationId } });
    if (!challenge || challenge.tokenHash !== createHash('sha256').update(code).digest('hex')) {
      if (challenge && challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
        await this.prisma.customerVerification.update({ where: { id: verificationId }, data: { status: 'EXPIRED' } });
      }
      throw new BadRequestException('Code invalide ou expiré.');
    }
    await this.prisma.$transaction(async tx => {
      await tx.customerVerification.update({ where: { id: challenge.id }, data: { status: 'VERIFIED', verifiedAt: now } });
      await tx.customerAccount.update({ where: { id: challenge.customerAccountId }, data: channel === 'PHONE'
        ? { phoneVerifiedAt: now } : { emailVerifiedAt: now } });
    });
    const account = await this.prisma.customerAccount.findUniqueOrThrow({
      where: { id: challenge.customerAccountId }, select: { phoneVerifiedAt: true, emailVerifiedAt: true },
    });
    const active = Boolean(account.phoneVerifiedAt && account.emailVerifiedAt);
    if (active) await this.prisma.customerAccount.update({ where: { id: challenge.customerAccountId }, data: { status: 'ACTIVE' } });
    return { verified: true, accountActivated: active };
  }

  async login(identifier: string, password: string) {
    const normalized = identifier.trim();
    const account = await this.prisma.customerAccount.findFirst({
      where: { OR: [{ phoneNumber: normalized }, { email: normalized.toLowerCase() }] },
    });
    if (!account || !(await this.verifyPassword(password, account.passwordHash)) || account.status !== 'ACTIVE') {
      throw new UnauthorizedException('Identifiants incorrects ou compte non activé.');
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_MS);
    await this.prisma.customerSession.create({
      data: { customerAccountId: account.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt },
    });
    return { accessToken: token, tokenType: 'Bearer', expiresAt: expiresAt.toISOString(), customerId: account.id };
  }

  async authenticate(token: string): Promise<CustomerPrincipal | null> {
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const session = await this.prisma.customerSession.findUnique({
      where: { tokenHash }, include: { customerAccount: { select: { status: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.customerAccount.status !== 'ACTIVE') return null;
    return { customerAccountId: session.customerAccountId, sessionId: session.id };
  }


  async getOwnProfile(customerId: string) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id: customerId },
      select: {
        id: true, surname: true, firstNames: true, profileType: true, birthDate: true,
        email: true, phoneNumber: true, country: true, city: true, district: true,
        neighborhood: true, status: true, createdAt: true,
      },
    });
    if (!account) throw new BadRequestException('Compte client introuvable.');
    return account;
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.customerSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async createDeposit(customerId: string, input: { productCode: string; amount: number; paymentChannel: string; paymentReference?: string }, idempotencyKey: string) {
    if (!idempotencyKey || idempotencyKey.length > 128) throw new BadRequestException('En-tête Idempotency-Key obligatoire.');
    const existing = await this.prisma.customerRequest.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.customerAccountId !== customerId) throw new ConflictException('Clé de requête déjà utilisée.');
      if (existing.type !== 'SAVINGS_DEPOSIT' || existing.productCode !== input.productCode ||
          existing.amount !== input.amount || existing.paymentChannel !== input.paymentChannel ||
          existing.paymentReference !== (input.paymentReference ?? null)) {
        throw new ConflictException('Cette clé de requête a déjà été utilisée avec des données différentes.');
      }
      return existing;
    }
    return this.prisma.customerRequest.create({ data: {
      reference: 'MP-' + randomUUID().slice(0, 8).toUpperCase(),
      customerAccountId: customerId, type: 'SAVINGS_DEPOSIT', status: 'PENDING',
      productCode: input.productCode, amount: input.amount, currency: 'XAF',
      paymentChannel: input.paymentChannel, paymentReference: input.paymentReference ?? null,
      idempotencyKey,
    }});
  }

  async createWithdrawal(customerId: string, input: { amount?: number }, idempotencyKey: string) {
    if (!idempotencyKey || idempotencyKey.length > 128) throw new BadRequestException('En-tête Idempotency-Key obligatoire.');
    const existing = await this.prisma.customerRequest.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.customerAccountId !== customerId) throw new ConflictException('Clé de requête déjà utilisée.');
      if (existing.type !== 'MONTHLY_WITHDRAWAL' || existing.amount !== (input.amount ?? null)) {
        throw new ConflictException('Cette clé de requête a déjà été utilisée avec des données différentes.');
      }
      return existing;
    }
    return this.prisma.customerRequest.create({ data: {
      reference: 'MP-' + randomUUID().slice(0, 8).toUpperCase(),
      customerAccountId: customerId, type: 'MONTHLY_WITHDRAWAL', status: 'PENDING',
      amount: input.amount ?? null, currency: 'XAF', idempotencyKey,
    }});
  }

  listRequests(customerId: string) {
    return this.prisma.customerRequest.findMany({
      where: { customerAccountId: customerId },
      orderBy: { requestedAt: 'desc' },
      select: { reference: true, type: true, status: true, productCode: true, amount: true, currency: true, requestedAt: true, decidedAt: true, receiptReference: true, rejectionReason: true },
    });
  }

  listSavingsAccounts(customerId: string) {
    return this.prisma.customerSavingsAccount.findMany({
      where: { customerAccountId: customerId },
      orderBy: { productCode: 'asc' },
      select: { productCode: true, balance: true, currency: true, updatedAt: true },
    });
  }

  async getDepositReceipt(customerId: string, reference: string) {
    const request = await this.prisma.customerRequest.findFirst({
      where: {
        customerAccountId: customerId,
        reference,
        type: 'SAVINGS_DEPOSIT',
        status: 'APPROVED',
        receiptReference: { not: null },
      },
      include: {
        ledgerEntry: { select: { reference: true, amount: true, currency: true, balanceAfter: true, createdAt: true } },
      },
    });
    if (!request || !request.ledgerEntry) {
      throw new BadRequestException('Reçu indisponible : dépôt non validé ou écriture comptable absente.');
    }
    return {
      receiptReference: request.receiptReference,
      requestReference: request.reference,
      productCode: request.productCode,
      amount: request.amount,
      currency: request.currency,
      paymentChannel: request.paymentChannel,
      paymentReference: request.paymentReference,
      validatedAt: request.decidedAt,
      ledger: request.ledgerEntry,
    };
  }
}
