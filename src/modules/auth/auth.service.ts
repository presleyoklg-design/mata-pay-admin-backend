import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AdminAuthenticatedPrincipal } from './admin-authenticated-principal';

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_COST = 16_384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELISM = 1;
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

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
  constructor(private readonly prisma: PrismaService) {}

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

  async login(professionalIdentifier: string, password: string) {
    const normalizedIdentifier = professionalIdentifier.trim();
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
      throw new UnauthorizedException('Identifiants incorrects ou compte indisponible.');
    }

    const passwordIsValid = await this.verifyPassword(password, account.passwordHash);
    if (!passwordIsValid || account.status !== 'ACTIVE') {
      throw new UnauthorizedException('Identifiants incorrects ou compte indisponible.');
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await this.prisma.adminSession.create({
      data: {
        adminAccountId: account.id,
        tokenHash,
        expiresAt,
      },
    });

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

  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
