import { ConflictException, Injectable, UnauthorizedException, ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual, randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';

const PASSWORD_KEY_LENGTH = 64;
const SESSION_MS = 12 * 60 * 60 * 1000;
const VERIFY_MS = 10 * 60 * 1000;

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

  async register(input: { phoneNumber: string; email: string; password: string }) {
    const phoneNumber = input.phoneNumber.trim();
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.customerAccount.findFirst({
      where: { OR: [{ phoneNumber }, { email }] }, select: { id: true },
    });
    if (existing) throw new ConflictException('Ce numéro ou cette adresse e-mail est déjà utilisé.');

    const account = await this.prisma.customerAccount.create({
      data: { phoneNumber, email, passwordHash: await this.hashPassword(input.password) },
      select: { id: true, status: true },
    });
    const challenges: Array<{ channel: 'PHONE' | 'EMAIL'; code: string }> = [];
    for (const channel of ['PHONE', 'EMAIL'] as const) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await this.prisma.customerVerification.create({
        data: {
          customerAccountId: account.id, channel,
          tokenHash: createHash('sha256').update(code).digest('hex'),
          expiresAt: new Date(Date.now() + VERIFY_MS),
        },
      });
      challenges.push({ channel, code });
    }

    // Codes are exposed only for local development. No false claim of SMS/email delivery.
    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('La livraison SMS/e-mail doit être configurée avant l’activation des inscriptions.');
    }
    return { customerId: account.id, status: account.status, verification: challenges, deliveryMode: 'DEVELOPMENT_ONLY' };
  }

  async verify(customerId: string, channel: 'PHONE' | 'EMAIL', code: string) {
    const hash = createHash('sha256').update(code).digest('hex');
    const challenge = await this.prisma.customerVerification.findFirst({
      where: { customerAccountId: customerId, channel, tokenHash: hash, status: 'PENDING', expiresAt: { gt: new Date() } },
    });
    if (!challenge) throw new BadRequestException('Code invalide ou expiré.');
    await this.prisma.$transaction(async tx => {
      await tx.customerVerification.update({ where: { id: challenge.id }, data: { status: 'VERIFIED', verifiedAt: new Date() } });
      await tx.customerAccount.update({ where: { id: customerId }, data: channel === 'PHONE'
        ? { phoneVerifiedAt: new Date() } : { emailVerifiedAt: new Date() } });
    });
    const account = await this.prisma.customerAccount.findUniqueOrThrow({
      where: { id: customerId }, select: { phoneVerifiedAt: true, emailVerifiedAt: true },
    });
    const active = Boolean(account.phoneVerifiedAt && account.emailVerifiedAt);
    if (active) await this.prisma.customerAccount.update({ where: { id: customerId }, data: { status: 'ACTIVE' } });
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
    const session = await this.prisma.customerSession.create({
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

  async createDeposit(customerId: string, input: any, idempotencyKey: string) {
    if (!idempotencyKey || idempotencyKey.length > 128) throw new BadRequestException('En-tête Idempotency-Key obligatoire.');
    const existing = await this.prisma.customerRequest.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.customerAccountId !== customerId) throw new ConflictException('Clé de requête déjà utilisée.');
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

  async createWithdrawal(customerId: string, input: any, idempotencyKey: string) {
    if (!idempotencyKey || idempotencyKey.length > 128) throw new BadRequestException('En-tête Idempotency-Key obligatoire.');
    const existing = await this.prisma.customerRequest.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.customerAccountId !== customerId) throw new ConflictException('Clé de requête déjà utilisée.');
      return existing;
    }
    return this.prisma.customerRequest.create({ data: {
      reference: 'MP-' + randomUUID().slice(0, 8).toUpperCase(),
      customerAccountId: customerId, type: 'MONTHLY_WITHDRAWAL', status: 'PENDING',
      amount: input.amount ?? null, currency: 'XAF', idempotencyKey,
      verificationNote: input.note ?? null,
    }});
  }

  listRequests(customerId: string) {
    return this.prisma.customerRequest.findMany({
      where: { customerAccountId: customerId },
      orderBy: { requestedAt: 'desc' },
      select: { reference: true, type: true, status: true, productCode: true, amount: true, currency: true, requestedAt: true, decidedAt: true, receiptReference: true, rejectionReason: true },
    });
  }
}
