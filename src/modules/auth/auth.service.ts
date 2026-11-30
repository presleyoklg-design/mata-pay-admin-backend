import {
  Injectable,
  UnauthorizedException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { AdminAuthenticatedPrincipal } from './admin-authenticated-principal';

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_COST = 16_384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELISM = 1;
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_IDENTIFIER_FAILURES = 5;
const MAX_IP_FAILURES = 25;

type AccountWithGrants = {
  id: string;
  professionalIdentifier: string;
  passwordHash: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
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
