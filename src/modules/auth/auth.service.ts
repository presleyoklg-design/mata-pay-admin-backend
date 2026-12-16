import { Prisma } from '@prisma/client';
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { AdminAuthenticatedPrincipal } from './admin-authenticated-principal';
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  totpEnrollmentUri,
  findVerifiedTotpStep,
} from './totp';

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_COST = 16_384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELISM = 1;
// Persistent admin sessions survive browser refresh/reopen for up to 24 hours.
// Expired or revoked sessions still require a fresh login and MFA.
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_IDENTIFIER_FAILURES = 5;
const MAX_IP_FAILURES = 25;

type AccountWithGrants = {
  id: string;
  professionalIdentifier: string;
  passwordHash: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
  totpSecretEncrypted: string | null;
  totpEnabledAt: Date | null;
  totpRecoveryCodeHashes: string[];
  roles: Array<{
    role: {
      code: string;
      permissions: Array<{ permission: { code: string } }>;
    };
  }>;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private derivePasswordHash(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      scrypt(
        password,
        salt,
        SCRYPT_KEY_LENGTH,
        {
          N: SCRYPT_COST,
          r: SCRYPT_BLOCK_SIZE,
          p: SCRYPT_PARALLELISM,
          maxmem: 64 * 1024 * 1024,
        },
        (error, derivedKey) => {
          if (error) reject(error);
          else resolve(derivedKey);
        },
      );
    });
  }

  /**
   * Used only by a controlled provisioning procedure, never exposed as a route.
   * Store the returned value in AdminAccount.passwordHash.
   */
  async hashPasswordForProvisioning(password: string): Promise<string> {
    if (password.length < 12 || password.length > 128) {
      throw new Error('Le mot de passe doit contenir entre 12 et 128 caractères.');
    }
    const salt = randomBytes(16);
    const derived = await this.derivePasswordHash(password, salt);
    return [
      'scrypt',
      SCRYPT_COST,
      SCRYPT_BLOCK_SIZE,
      SCRYPT_PARALLELISM,
      salt.toString('base64'),
      derived.toString('base64'),
    ].join('$');
  }

  private async verifyPassword(password: string, encoded: string): Promise<boolean> {
    const parts = encoded.split('$');
    if (
      parts.length !== 6 ||
      parts[0] !== 'scrypt' ||
      Number(parts[1]) !== SCRYPT_COST ||
      Number(parts[2]) !== SCRYPT_BLOCK_SIZE ||
      Number(parts[3]) !== SCRYPT_PARALLELISM
    ) {
      return false;
    }

    try {
      const salt = Buffer.from(parts[4], 'base64');
      const expected = Buffer.from(parts[5], 'base64');
      if (salt.length !== 16 || expected.length !== SCRYPT_KEY_LENGTH) {
        return false;
      }
      const actual = await this.derivePasswordHash(password, salt);
      return timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  private accountGrants(account: AccountWithGrants) {
    return {
      roleCodes: [...new Set(account.roles.map(({ role }) => role.code))],
      permissions: [
        ...new Set(
          account.roles.flatMap(({ role }) =>
            role.permissions.map(({ permission }) => permission.code),
          ),
        ),
      ],
    };
  }

  private loginBucketIds(identifier: string, clientIp: string, windowStart: number): string[] {
    const normalizedIp = clientIp.trim().slice(0, 128) || 'unknown';
    return [
      createHash('sha256').update(`identifier:${identifier}:${windowStart}`).digest('hex'),
      createHash('sha256').update(`ip:${normalizedIp}:${windowStart}`).digest('hex'),
    ];
  }

  private async enforceLoginRateLimit(identifier: string, clientIp: string): Promise<void> {
    const now = Date.now();
    const windowStart = Math.floor(now / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS;
    const ids = this.loginBucketIds(identifier, clientIp, windowStart);
    const buckets = await this.prisma.loginAttemptBucket.findMany({
      where: { id: { in: ids }, expiresAt: { gt: new Date(now) } },
      select: { id: true, failures: true },
    });
    const identifierId = ids[0];
    const ipId = ids[1];
    if (buckets.some((bucket) =>
      (bucket.id === identifierId && bucket.failures >= MAX_IDENTIFIER_FAILURES) ||
      (bucket.id === ipId && bucket.failures >= MAX_IP_FAILURES),
    )) {
      await this.audit.record({
        actorAccountId: 'SYSTEM',
        actorType: 'SYSTEM',
        action: 'ADMIN_LOGIN_THROTTLED',
        targetAccountId: 'UNKNOWN',
        scope: 'AUTHENTICATION',
        requestId: randomUUID(),
        reason: 'Limite de tentatives de connexion atteinte.',
        outcome: 'DENIED',
      });
      throw new HttpException(
        'Trop de tentatives de connexion. Réessayez après la fin de la période de sécurité.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async recordLoginFailure(identifier: string, clientIp: string): Promise<void> {
    const now = Date.now();
    const windowStart = Math.floor(now / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS;
    const expiresAt = new Date(windowStart + LOGIN_WINDOW_MS);
    const ids = this.loginBucketIds(identifier, clientIp, windowStart);
    await Promise.all(ids.map((id) =>
      this.prisma.loginAttemptBucket.upsert({
        where: { id },
        create: { id, failures: 1, expiresAt },
        update: { failures: { increment: 1 }, expiresAt },
      }),
    ));
    await this.prisma.loginAttemptBucket.deleteMany({
      where: { expiresAt: { lt: new Date(now - LOGIN_WINDOW_MS) } },
    });
  }

  async login(professionalIdentifier: string, password: string, clientIp = 'unknown') {
    const normalizedIdentifier = professionalIdentifier.trim();
    await this.enforceLoginRateLimit(normalizedIdentifier, clientIp);
    const account = (await this.prisma.adminAccount.findUnique({
      where: { professionalIdentifier: normalizedIdentifier },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    })) as AccountWithGrants | null;

    if (!account) {
      // Perform a comparable password derivation to reduce identifier timing leaks.
      await this.derivePasswordHash(password, Buffer.alloc(16, 7));
      await this.recordLoginFailure(normalizedIdentifier, clientIp);
      await this.recordAuthenticationDenial('UNKNOWN');
      throw new UnauthorizedException('Identifiants incorrects ou compte indisponible.');
    }

    const passwordIsValid = await this.verifyPassword(password, account.passwordHash);
    if (!passwordIsValid || account.status !== 'ACTIVE') {
      await this.recordLoginFailure(normalizedIdentifier, clientIp);
      await this.recordAuthenticationDenial(account.id);
      throw new UnauthorizedException('Identifiants incorrects ou compte indisponible.');
    }

    if (account.totpEnabledAt) {
      if (!account.totpSecretEncrypted) {
        throw new UnauthorizedException('Configuration de double authentification invalide.');
      }
      const challengeToken = randomBytes(32).toString('base64url');
      const challengeExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
      await this.prisma.$transaction(async (tx) => {
        await tx.adminLoginChallenge.create({
          data: {
            adminAccountId: account.id,
            tokenHash: createHash('sha256').update(challengeToken).digest('hex'),
            expiresAt: challengeExpiresAt,
          },
        });
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: account.id,
          actorType: 'HUMAN',
          action: 'ADMIN_LOGIN_PASSWORD_VERIFIED_MFA_REQUIRED',
          targetAccountId: account.id,
          scope: 'AUTHENTICATION',
          requestId: randomUUID(),
          reason: 'Mot de passe vérifié ; deuxième facteur requis.',
          outcome: 'SUCCESS',
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return {
        requiresTwoFactor: true as const,
        challengeToken,
        expiresAt: challengeExpiresAt.toISOString(),
      };
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    const session = await this.prisma.adminSession.create({
      data: {
        adminAccountId: account.id,
        tokenHash,
        expiresAt,
      },
    });

    try {
      await this.audit.record({
        actorAccountId: account.id,
        actorType: 'HUMAN',
        action: 'ADMIN_LOGIN_SUCCESS',
        targetAccountId: account.id,
        scope: 'AUTHENTICATION',
        requestId: randomUUID(),
        reason: 'Authentification administrateur réussie.',
        outcome: 'SUCCESS',
      });
    } catch (error) {
      await this.prisma.adminSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw error;
    }

    return {
      accessToken: rawToken,
      tokenType: 'Bearer' as const,
      expiresAt: expiresAt.toISOString(),
    };
  }


  async beginMfaEnrollment(accountId: string) {
    const account = await this.prisma.adminAccount.findUnique({
      where: { id: accountId },
      select: { id: true, professionalIdentifier: true, totpEnabledAt: true },
    });
    if (!account) throw new NotFoundException('Compte administrateur introuvable.');
    if (account.totpEnabledAt) {
      throw new ConflictException('La double authentification est déjà activée.');
    }

    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await this.prisma.$transaction(async (tx) => {
      await tx.adminAccount.update({
        where: { id: accountId },
        data: {
          totpPendingSecretEncrypted: encrypted,
          totpPendingExpiresAt: expiresAt,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_MFA_ENROLLMENT_STARTED',
        targetAccountId: accountId,
        scope: 'AUTHENTICATION',
        requestId: randomUUID(),
        reason: 'Initialisation de la configuration TOTP.',
        outcome: 'SUCCESS',
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return {
      secret,
      otpauthUri: totpEnrollmentUri(account.professionalIdentifier, secret),
      expiresAt: expiresAt.toISOString(),
      instructions: 'Ajoutez ce compte dans une application d’authentification, puis confirmez avec le code à six chiffres.',
    };
  }

  async confirmMfaEnrollment(accountId: string, code: string, clientIp = 'unknown') {
    const account = await this.prisma.adminAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        totpPendingSecretEncrypted: true,
        totpPendingExpiresAt: true,
        totpEnabledAt: true,
        professionalIdentifier: true,
      },
    });
    if (!account) throw new NotFoundException('Compte administrateur introuvable.');
    if (account.totpEnabledAt) {
      throw new ConflictException('La double authentification est déjà activée.');
    }
    if (
      !account.totpPendingSecretEncrypted ||
      !account.totpPendingExpiresAt ||
      account.totpPendingExpiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException('La configuration TOTP est absente ou expirée. Recommencez.');
    }

    await this.enforceLoginRateLimit(account.professionalIdentifier, clientIp);
    const secret = decryptTotpSecret(account.totpPendingSecretEncrypted);
    const enrollmentStep = findVerifiedTotpStep(secret, code);
    if (enrollmentStep === null) {
      await this.recordLoginFailure(account.professionalIdentifier, clientIp);
      await this.audit.record({
        actorAccountId: accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_MFA_ENROLLMENT_DENIED',
        targetAccountId: accountId,
        scope: 'AUTHENTICATION',
        requestId: randomUUID(),
        reason: 'Code TOTP incorrect lors de la confirmation.',
        outcome: 'DENIED',
      });
      throw new BadRequestException('Code d’authentification incorrect.');
    }

    const recovery = generateRecoveryCodes();
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.adminAccount.update({
        where: { id: accountId },
        data: {
          totpSecretEncrypted: account.totpPendingSecretEncrypted,
          totpPendingSecretEncrypted: null,
          totpPendingExpiresAt: null,
          totpEnabledAt: now,
          totpLastUsedStep: enrollmentStep,
          totpRecoveryCodeHashes: recovery.hashes,
        },
      });
      await tx.adminSession.updateMany({
        where: { adminAccountId: accountId, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_MFA_ENABLED',
        targetAccountId: accountId,
        scope: 'AUTHENTICATION',
        requestId: randomUUID(),
        reason: 'Double authentification TOTP activée ; sessions existantes révoquées.',
        outcome: 'SUCCESS',
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return {
      enabled: true,
      recoveryCodes: recovery.codes,
      message: 'Conservez ces codes de récupération hors ligne. Ils ne seront plus affichés.',
      sessionsRevoked: true,
    };
  }

  async completeMfaLogin(challengeToken: string, code: string, clientIp = 'unknown') {
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(challengeToken)) {
      throw new UnauthorizedException('Vérification de connexion invalide ou expirée.');
    }
    const tokenHash = createHash('sha256').update(challengeToken).digest('hex');
    const challenge = await this.prisma.adminLoginChallenge.findUnique({
      where: { tokenHash },
      include: {
        adminAccount: {
          include: {
            roles: {
              include: {
                role: {
                  include: {
                    permissions: { include: { permission: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (
      !challenge ||
      challenge.usedAt ||
      challenge.expiresAt.getTime() <= Date.now() ||
      challenge.adminAccount.status !== 'ACTIVE' ||
      !challenge.adminAccount.totpSecretEncrypted
    ) {
      throw new UnauthorizedException('Vérification de connexion invalide ou expirée.');
    }

    const account = challenge.adminAccount as AccountWithGrants;
    if (!account.totpSecretEncrypted) {
      throw new UnauthorizedException('Configuration de double authentification invalide.');
    }
    await this.enforceLoginRateLimit(account.professionalIdentifier, clientIp);
    const secret = decryptTotpSecret(account.totpSecretEncrypted);
    const validTotpStep = findVerifiedTotpStep(secret, code);
    const validTotp = validTotpStep !== null;
    const recoveryHash = hashRecoveryCode(code);
    const recoveryIndex = account.totpRecoveryCodeHashes.indexOf(recoveryHash);
    if (!validTotp && recoveryIndex < 0) {
      await this.recordLoginFailure(account.professionalIdentifier, clientIp);
      await this.recordAuthenticationDenial(account.id);
      throw new UnauthorizedException('Code incorrect ou vérification expirée.');
    }

    const rawToken = randomBytes(32).toString('base64url');
    const sessionTokenHash = createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.adminLoginChallenge.findUnique({ where: { id: challenge.id } });
      if (!current || current.usedAt || current.expiresAt.getTime() <= now.getTime()) {
        throw new UnauthorizedException('Vérification de connexion déjà utilisée ou expirée.');
      }
      const consumed = await tx.adminLoginChallenge.updateMany({
        where: { id: challenge.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException('Vérification de connexion déjà utilisée ou expirée.');
      }
      if (validTotpStep !== null) {
        const stepUpdate = await tx.adminAccount.updateMany({
          where: {
            id: account.id,
            OR: [
              { totpLastUsedStep: null },
              { totpLastUsedStep: { lt: validTotpStep } },
            ],
          },
          data: { totpLastUsedStep: validTotpStep },
        });
        if (stepUpdate.count !== 1) {
          throw new UnauthorizedException('Ce code TOTP a déjà été utilisé.');
        }
      }
      if (recoveryIndex >= 0) {
        await tx.adminAccount.update({
          where: { id: account.id },
          data: {
            totpRecoveryCodeHashes: account.totpRecoveryCodeHashes.filter((_, index) => index !== recoveryIndex),
          },
        });
      }
      await tx.adminSession.create({
        data: {
          adminAccountId: account.id,
          tokenHash: sessionTokenHash,
          expiresAt,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: account.id,
        actorType: 'HUMAN',
        action: 'ADMIN_LOGIN_SUCCESS_MFA',
        targetAccountId: account.id,
        scope: 'AUTHENTICATION',
        requestId: randomUUID(),
        reason: recoveryIndex >= 0
          ? 'Authentification réussie avec un code de récupération à usage unique.'
          : 'Authentification réussie avec un code TOTP.',
        outcome: 'SUCCESS',
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return {
      accessToken: rawToken,
      tokenType: 'Bearer' as const,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async authenticateToken(
    rawToken: string,
  ): Promise<(AdminAuthenticatedPrincipal & { sessionId: string }) | null> {
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(rawToken)) {
      return null;
    }

    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash },
      include: {
        adminAccount: {
          include: {
            roles: {
              include: {
                role: {
                  include: {
                    permissions: { include: { permission: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now() ||
      session.adminAccount.status !== 'ACTIVE'
    ) {
      return null;
    }

    const grants = this.accountGrants(session.adminAccount as AccountWithGrants);
    return {
      accountId: session.adminAccountId,
      status: session.adminAccount.status,
      permissions: grants.permissions,
      roleCodes: grants.roleCodes,
      sessionId: session.id,
      mfaEnabledAt: session.adminAccount.totpEnabledAt,
    };
  }

  private async recordAuthenticationDenial(targetAccountId: string): Promise<void> {
    await this.audit.record({
      actorAccountId: 'SYSTEM',
      actorType: 'SYSTEM',
      action: 'ADMIN_LOGIN_DENIED',
      targetAccountId,
      scope: 'AUTHENTICATION',
      requestId: randomUUID(),
      reason: 'Identifiants incorrects ou compte indisponible.',
      outcome: 'DENIED',
    });
  }

  async revokeSession(sessionId: string, actorAccountId: string): Promise<void> {
    const result = await this.prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (result.count > 0) {
      await this.audit.record({
        actorAccountId,
        actorType: 'HUMAN',
        action: 'ADMIN_LOGOUT_SUCCESS',
        targetAccountId: actorAccountId,
        scope: 'AUTHENTICATION',
        requestId: randomUUID(),
        reason: 'Déconnexion administrateur et révocation de session.',
        outcome: 'SUCCESS',
      });
    }
  }
}
