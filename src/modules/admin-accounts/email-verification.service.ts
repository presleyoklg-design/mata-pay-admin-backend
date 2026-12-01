import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BrevoEmailService } from './brevo-email.service';

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_DAILY_REQUESTS = 5;
const MAX_DAILY_REQUESTS = 5;

@Injectable()
export class EmailVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly brevo: BrevoEmailService,
    private readonly config: ConfigService,
  ) {}

  private codeHash(accountId: string, email: string, code: string): string {
    const pepper = this.config.get<string>('EMAIL_VERIFICATION_PEPPER');
    if (!pepper || pepper.length < 32) {
      throw new ServiceUnavailableException('La vérification e-mail n’est pas configurée.');
    }
    return createHmac('sha256', pepper)
      .update(`${accountId}:${email}:${code}`)
      .digest('hex');
  }

  async request(accountId: string, rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    const account = await this.prisma.adminAccount.findUnique({
      where: { id: accountId },
      select: { id: true, status: true, email: true, pendingEmail: true, emailVerifiedAt: true },
    });
    if (!account) throw new NotFoundException('Compte administrateur introuvable.');
    if (account.status !== 'ACTIVE') {
      throw new BadRequestException('Le compte doit être actif pour vérifier une adresse.');
    }

    const collision = await this.prisma.adminAccount.findFirst({
      where: { id: { not: accountId }, OR: [{ email }, { pendingEmail: email }] },
      select: { id: true },
    });
    if (collision) throw new ConflictException('Cette adresse e-mail est déjà associée à un compte.');

    if (account.email === email && account.emailVerifiedAt) {
      return { status: 'VERIFIED', email, verifiedAt: account.emailVerifiedAt };
    }

    const now = new Date();
    const dailyRequests = await this.prisma.adminEmailVerification.count({
      where: { adminAccountId: accountId, createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    });
    if (dailyRequests >= MAX_DAILY_REQUESTS) {
      throw new HttpException('Limite quotidienne de demandes atteinte.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const dailyRequests = await this.prisma.adminEmailVerification.count({
      where: { adminAccountId: accountId, createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    });
    if (dailyRequests >= MAX_DAILY_REQUESTS) {
      throw new HttpException('Limite quotidienne de demandes atteinte.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const recent = await this.prisma.adminEmailVerification.findFirst({
      where: { adminAccountId: accountId, createdAt: { gt: new Date(now.getTime() - RESEND_COOLDOWN_MS) } },
      select: { id: true },
    });
    if (recent) throw new HttpException('Veuillez attendre avant de demander un nouveau code.', HttpStatus.TOO_MANY_REQUESTS);

    const code = randomInt(100000, 1_000_000).toString();
    const challengeId = randomUUID();
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
    const hash = this.codeHash(accountId, email, code);

    await this.prisma.$transaction(async (tx) => {
      await tx.adminAccount.update({
        where: { id: accountId },
        data: { pendingEmail: email },
      });
      await tx.adminEmailVerification.updateMany({
        where: { adminAccountId: accountId, consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.adminEmailVerification.create({
        data: {
          id: challengeId,
          adminAccountId: accountId,
          email,
          codeHash: hash,
          expiresAt,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_EMAIL_VERIFICATION_REQUESTED',
        targetAccountId: accountId,
        scope: 'ADMIN_PROFILE',
        requestId: challengeId,
        reason: 'Demande de vérification de sa propre adresse e-mail.',
        outcome: 'SUCCESS',
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    try {
      await this.brevo.sendVerificationCode(email, code);
    } catch {
      await this.prisma.$transaction(async (tx) => {
        await tx.adminEmailVerification.updateMany({
          where: { id: challengeId, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: accountId,
          actorType: 'HUMAN',
          action: 'ADMIN_EMAIL_VERIFICATION_SEND_FAILED',
          targetAccountId: accountId,
          scope: 'ADMIN_PROFILE',
          requestId: challengeId,
          reason: 'Le fournisseur n’a pas accepté l’envoi du code de vérification.',
          outcome: 'FAILED',
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      throw new ServiceUnavailableException('Impossible d’envoyer le code. Vérifiez la configuration du service e-mail.');
    }

    return { status: 'PENDING', email, expiresAt: expiresAt.toISOString() };
  }

  async confirm(accountId: string, code: string) {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.adminEmailVerification.findFirst({
        where: {
          adminAccountId: accountId,
          consumedAt: null,
          expiresAt: { gt: now },
          attempts: { lt: MAX_ATTEMPTS },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!challenge) return { status: 'INVALID' as const };

      const changed = await tx.adminEmailVerification.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          attempts: challenge.attempts,
          expiresAt: { gt: now },
        },
        data: { attempts: { increment: 1 } },
      });
      if (changed.count !== 1) return { status: 'INVALID' as const };

      const expected = Buffer.from(challenge.codeHash, 'hex');
      const supplied = Buffer.from(this.codeHash(accountId, challenge.email, code), 'hex');
      const valid = expected.length === supplied.length && timingSafeEqual(expected, supplied);

      if (!valid) {
        if (challenge.attempts + 1 >= MAX_ATTEMPTS) {
          await tx.adminEmailVerification.updateMany({
            where: { id: challenge.id, consumedAt: null },
            data: { consumedAt: now },
          });
        }
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: accountId,
          actorType: 'HUMAN',
          action: 'ADMIN_EMAIL_VERIFICATION_DENIED',
          targetAccountId: accountId,
          scope: 'ADMIN_PROFILE',
          requestId: challenge.id,
          reason: 'Code de vérification incorrect ou tentative expirée.',
          outcome: 'DENIED',
        });
        return { status: 'INVALID' as const };
      }

      const account = await tx.adminAccount.findUnique({
        where: { id: accountId },
        select: { id: true, pendingEmail: true },
      });
      if (!account || account.pendingEmail !== challenge.email) {
        await tx.adminEmailVerification.updateMany({
          where: { id: challenge.id, consumedAt: null },
          data: { consumedAt: now },
        });
        return { status: 'INVALID' as const };
      }

      await tx.adminEmailVerification.update({
        where: { id: challenge.id },
        data: { consumedAt: now },
      });
      await tx.adminAccount.update({
        where: { id: accountId },
        data: { email: challenge.email, pendingEmail: null, emailVerifiedAt: now },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_EMAIL_VERIFIED',
        targetAccountId: accountId,
        scope: 'ADMIN_PROFILE',
        requestId: challenge.id,
        reason: 'Adresse e-mail personnelle confirmée avec un code à usage unique.',
        outcome: 'SUCCESS',
      });
      return { status: 'VERIFIED' as const, email: challenge.email, verifiedAt: now };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.status !== 'VERIFIED') {
      throw new BadRequestException('Code incorrect, expiré ou déjà utilisé.');
    }
    return { status: result.status, email: result.email, verifiedAt: result.verifiedAt.toISOString() };
  }
}
