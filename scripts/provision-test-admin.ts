import { Prisma, PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID, scrypt } from 'node:crypto';
import { createAuditEvent } from '../src/modules/audit/audit-event';

const prisma = new PrismaClient();
const KEY_LENGTH = 64;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const EXPECTED_DATABASE = 'mata_pay_admin_test';
const REQUIRED_CONFIRMATION = 'CREATE_TEST_ADMIN_ONLY';

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      KEY_LENGTH,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

function assertTestDatabase(): void {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL absent.');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('DATABASE_URL invalide.');
  }
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (
    parsed.protocol !== 'postgresql:' ||
    databaseName !== EXPECTED_DATABASE ||
    process.env.MATA_PAY_TEST_DATABASE_NAME !== EXPECTED_DATABASE
  ) {
    throw new Error('Refus de sécurité : cette procédure accepte uniquement la base isolée mata_pay_admin_test.');
  }
}

async function main(): Promise<void> {
  assertTestDatabase();

  if (process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('Cette procédure est réservée au workflow GitHub protégé de préproduction.');
  }
  if (process.env.MFA_REQUIRED !== 'true') {
    throw new Error('MFA_REQUIRED=true est obligatoire.');
  }
  const encryptionKey = Buffer.from(process.env.MFA_ENCRYPTION_KEY ?? '', 'base64');
  if (encryptionKey.length !== 32) {
    throw new Error('MFA_ENCRYPTION_KEY doit représenter exactement 32 octets.');
  }
  if (process.env.MATA_PAY_TEST_BOOTSTRAP_CONFIRM !== REQUIRED_CONFIRMATION) {
    throw new Error('Confirmation de préproduction absente.');
  }
  if (process.env.MATA_PAY_TEST_BOOTSTRAP_APPROVAL !== 'CREER-COMPTE-TEST') {
    throw new Error('Confirmation explicite absente : aucun compte créé.');
  }

  const professionalIdentifier = (process.env.MATA_PAY_TEST_IDENTIFIER ?? '').trim();
  const password = process.env.MATA_PAY_TEST_INITIAL_PASSWORD ?? '';
  if (professionalIdentifier.length < 3 || professionalIdentifier.length > 80) {
    throw new Error('Identifiant de test invalide.');
  }
  if (password.length < 16 || password.length > 128) {
    throw new Error('Le mot de passe temporaire doit contenir entre 16 et 128 caractères.');
  }

  const passwordHash = await hashPassword(password);
  const account = await prisma.$transaction(async (tx) => {
    const existingTestRole = await tx.role.findUnique({ where: { code: 'TEST' } });
    if (existingTestRole) {
      throw new Error('Le rôle TEST existe déjà : procédure verrouillée pour éviter toute réutilisation.');
    }

    const profilePermission = await tx.permission.findUnique({
      where: { code: 'admin.profile.read' },
    });
    const overviewPermission = await tx.permission.findUnique({
      where: { code: 'admin.sa.overview.read' },
    });
    if (!profilePermission || !overviewPermission) {
      throw new Error('Permissions initiales absentes : synchroniser le catalogue avant le provisionnement.');
    }

    const createdRole = await tx.role.create({
      data: {
        code: 'TEST',
        name: 'Compte technique temporaire de test',
        privilegeLevel: null,
        isSystemRole: true,
      },
    });

    await tx.rolePermission.createMany({
      data: [
        { roleId: createdRole.id, permissionId: profilePermission.id },
        { roleId: createdRole.id, permissionId: overviewPermission.id },
      ],
    });

    const createdAccount = await tx.adminAccount.create({
      data: {
        professionalIdentifier,
        passwordHash,
        status: 'ACTIVE',
        roles: { create: { role: { connect: { id: createdRole.id } } } },
      },
      select: { id: true, professionalIdentifier: true, status: true, createdAt: true },
    });

    const head = await tx.auditChainHead.findUnique({
      where: { id: 'global' },
      select: { eventHash: true },
    });
    const event = createAuditEvent({
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      actorAccountId: 'SYSTEM',
      actorType: 'SYSTEM',
      action: 'ADMIN_TEST_ACCOUNT_BOOTSTRAPPED',
      targetAccountId: createdAccount.id,
      scope: 'TEST_ENVIRONMENT_ONLY',
      requestId: randomUUID(),
      reason: 'Création d’un compte temporaire TEST avec profil personnel et indicateurs agrégés en lecture seule.',
      outcome: 'SUCCESS',
      previousEventHash: head?.eventHash ?? null,
    });

    await tx.auditEvent.create({
      data: {
        eventId: event.eventId,
        occurredAt: new Date(event.occurredAt),
        actorAccountId: event.actorAccountId,
        actorType: event.actorType,
        action: event.action,
        targetAccountId: event.targetAccountId,
        scope: event.scope,
        requestId: event.requestId,
        reason: event.reason,
        outcome: event.outcome,
        previousEventHash: event.previousEventHash,
        eventHash: event.eventHash,
      },
    });
    await tx.auditChainHead.upsert({
      where: { id: 'global' },
      create: { id: 'global', eventHash: event.eventHash },
      update: { eventHash: event.eventHash },
    });

    return createdAccount;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  console.info('Compte TEST créé dans la base isolée de préproduction.');
  console.info(JSON.stringify(account, null, 2));
  console.info('Droits : profil personnel et tableau de bord agrégé en lecture seule uniquement.');
  console.info('Aucun rôle SA, aucune gestion de comptes ou permissions, aucune opération financière.');
  console.info('À la première connexion, enrôler la 2FA et conserver les codes de récupération hors ligne.');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Échec du provisionnement TEST.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
