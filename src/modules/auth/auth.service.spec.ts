import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { encryptTotpSecret } from './totp';
import { PrismaService } from '../../database/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let audit: { record: jest.Mock; recordWithinTransaction: jest.Mock };
  let prisma: {
    adminAccount: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    loginAttemptBucket: { findMany: jest.Mock; upsert: jest.Mock; deleteMany: jest.Mock };
    adminLoginChallenge: { create: jest.Mock; findUnique: jest.Mock; updateMany: jest.Mock };
    $transaction: jest.Mock;
    adminSession: {
      create: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
    };
  };

  const activeAccount = (passwordHash: string) => ({
    id: 'account-1',
    professionalIdentifier: 'ADMIN-001',
    passwordHash,
    status: 'ACTIVE',
    totpSecretEncrypted: null,
    totpEnabledAt: null,
    totpRecoveryCodeHashes: [],
    roles: [
      {
        role: {
          code: 'ADM',
          permissions: [
            { permission: { code: 'admin.roles.read' } },
            { permission: { code: 'admin.permissions.read' } },
          ],
        },
      },
    ],
  });

  beforeEach(() => {
    prisma = {
      adminAccount: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      adminLoginChallenge: { create: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
      $transaction: jest.fn(),
      loginAttemptBucket: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      adminSession: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    audit = {
      record: jest.fn().mockResolvedValue({}),
      recordWithinTransaction: jest.fn().mockResolvedValue({}),
    };
    service = new AuthService(prisma as unknown as PrismaService, audit as never);
  });

  it('blocks login when the IP bucket reaches its shared-network threshold', async () => {
    const windowStart = Math.floor(Date.now() / (15 * 60 * 1000)) * (15 * 60 * 1000);
    const ipBucketId = createHash('sha256')
      .update(`ip:203.0.113.10:${windowStart}`)
      .digest('hex');
    prisma.loginAttemptBucket.findMany.mockResolvedValue([{ id: ipBucketId, failures: 25 }]);
    await expect(service.login('ADMIN-001', 'wrong', '203.0.113.10'))
      .rejects.toMatchObject({ status: 429 });
    expect(prisma.adminAccount.findUnique).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'ADMIN_LOGIN_THROTTLED', outcome: 'DENIED',
    }));
  });

  it('records failed attempts in hashed identifier and IP buckets', async () => {
    prisma.adminAccount.findUnique.mockResolvedValue(null);
    await expect(service.login('UNKNOWN-001', 'wrong', '203.0.113.10'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.loginAttemptBucket.upsert).toHaveBeenCalledTimes(2);
    const ids = prisma.loginAttemptBucket.upsert.mock.calls.map((call) => call[0].where.id);
    expect(ids.every((id: string) => /^[a-f0-9]{64}$/.test(id))).toBe(true);
    expect(ids).not.toContain('203.0.113.10');
  });

  it('requires a second-factor challenge after password verification for MFA-enabled accounts', async () => {
    const passwordHash = await service.hashPasswordForProvisioning('Correct-Horse-Battery-42!');
    const previousKey = process.env.MFA_ENCRYPTION_KEY;
    process.env.MFA_ENCRYPTION_KEY = Buffer.alloc(64, 7).toString('base64');
    const encryptedSecret = encryptTotpSecret('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    if (previousKey === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = previousKey;
    prisma.adminAccount.findUnique.mockResolvedValue({
      ...activeAccount(passwordHash),
      totpSecretEncrypted: encryptedSecret,
      totpEnabledAt: new Date(),
    });
    prisma.$transaction.mockImplementation((callback: (tx: any) => unknown) => callback(prisma));
    prisma.adminLoginChallenge.create.mockResolvedValue({});

    const result = await service.login('ADMIN-001', 'Correct-Horse-Battery-42!', '203.0.113.10');

    expect(result).toMatchObject({ requiresTwoFactor: true });
    expect('challengeToken' in result ? result.challengeToken : '').toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    expect(prisma.adminLoginChallenge.create).toHaveBeenCalledTimes(1);
    expect(prisma.adminSession.create).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'ADMIN_LOGIN_PASSWORD_VERIFIED_MFA_REQUIRED' }),
    );
  });

  it('creates salted scrypt password hashes and issues opaque sessions', async () => {
    const passwordHash = await service.hashPasswordForProvisioning(
      'Correct-Horse-Battery-42!',
    );
    prisma.adminAccount.findUnique.mockResolvedValue(activeAccount(passwordHash));

    const result = await service.login(
      'ADMIN-001',
      'Correct-Horse-Battery-42!',
    );

    expect(result.tokenType).toBe('Bearer');
    expect(result.accessToken).toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    expect(prisma.adminSession.create).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      actorAccountId: 'account-1', action: 'ADMIN_LOGIN_SUCCESS', outcome: 'SUCCESS',
    }));
    const savedSession = prisma.adminSession.create.mock.calls[0][0].data;
    expect(savedSession.tokenHash).toHaveLength(64);
    expect(savedSession.tokenHash).not.toBe(result.accessToken);
    expect(savedSession.adminAccountId).toBe('account-1');
    expect(savedSession.expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    expect(savedSession.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000);
  });

  it('rejects incorrect passwords with a generic authentication error', async () => {
    const passwordHash = await service.hashPasswordForProvisioning(
      'Correct-Horse-Battery-42!',
    );
    prisma.adminAccount.findUnique.mockResolvedValue(activeAccount(passwordHash));

    await expect(
      service.login('ADMIN-001', 'incorrect-password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.adminSession.create).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'ADMIN_LOGIN_DENIED', outcome: 'DENIED',
    }));
  });

  it('rejects accounts that are not ACTIVE', async () => {
    const passwordHash = await service.hashPasswordForProvisioning(
      'Correct-Horse-Battery-42!',
    );
    prisma.adminAccount.findUnique.mockResolvedValue({
      ...activeAccount(passwordHash),
      status: 'SUSPENDED',
    });

    await expect(
      service.login('ADMIN-001', 'Correct-Horse-Battery-42!'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.adminSession.create).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'ADMIN_LOGIN_DENIED', outcome: 'DENIED', targetAccountId: 'account-1',
    }));
  });

  it('loads role grants from database relations for a valid session', async () => {
    const token = Buffer.alloc(32, 4).toString('base64url');
    prisma.adminSession.findUnique.mockResolvedValue({
      id: 'session-1',
      adminAccountId: 'account-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      adminAccount: activeAccount('unused'),
    });

    await expect(service.authenticateToken(token)).resolves.toEqual({
      accountId: 'account-1',
      status: 'ACTIVE',
      permissions: ['admin.roles.read', 'admin.permissions.read'],
      roleCodes: ['ADM'],
      sessionId: 'session-1',
      mfaEnabledAt: null,
    });
  });

  it('rejects revoked and expired sessions', async () => {
    const token = Buffer.alloc(32, 5).toString('base64url');
    prisma.adminSession.findUnique.mockResolvedValue({
      id: 'session-1',
      adminAccountId: 'account-1',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() - 60_000),
      adminAccount: activeAccount('unused'),
    });

    await expect(service.authenticateToken(token)).resolves.toBeNull();
  });

  it('revokes the current session without deleting its record', async () => {
    await service.revokeSession('session-1', 'account-1');
    expect(prisma.adminSession.updateMany).toHaveBeenCalledWith({
      where: { id: 'session-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      actorAccountId: 'account-1', action: 'ADMIN_LOGOUT_SUCCESS', outcome: 'SUCCESS',
    }));
  });
});
