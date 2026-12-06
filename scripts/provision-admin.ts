import { Prisma, PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID, scrypt } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { createAuditEvent } from '../src/modules/audit/audit-event';

const prisma = new PrismaClient();
const KEY_LENGTH = 64;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const BOOTSTRAP_CONFIRMATION = 'CREATE_FIRST_SUPER_ADMIN';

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

async function askVisible(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/** Reads a password without echoing its characters to the terminal. */
async function askHidden(question: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Cette commande doit être exécutée dans un terminal interactif sécurisé.');
  }

  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');

  return new Promise<string>((resolve, reject) => {
    let value = '';
    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdout.write('\n');
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\u0003') {
          cleanup();
          reject(new Error('Opération interrompue.'));
          return;
        }
        if (char === '\r' || char === '\n') {
          cleanup();
          resolve(value);
          return;
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        if (char >= ' ' && char !== '\u007f') value += char;
      }
    };
    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL doit pointer vers la base PostgreSQL autorisée.');
  }
  if (process.env.MFA_REQUIRED !== 'true') {
    throw new Error('MFA_REQUIRED=true est obligatoire pour créer le premier Super Admin.');
  }
  const encodedEncryptionKey = (process.env.MFA_ENCRYPTION_KEY ?? '').trim();
  const encryptionKey = /^[a-fA-F0-9]{64}$/.test(encodedEncryptionKey)
    ? Buffer.from(encodedEncryptionKey, 'hex')
    : Buffer.from(encodedEncryptionKey, 'base64');
  const isCanonicalBase64 = encryptionKey.toString('base64') === encodedEncryptionKey;
  if (encryptionKey.length !== 32 || (!/^[a-fA-F0-9]{64}$/.test(encodedEncryptionKey) && !isCanonicalBase64)) {
    throw new Error('MFA_ENCRYPTION_KEY doit contenir 64 caractères hexadécimaux ou une clé Base64 canonique de 32 octets.');
  }
  if (process.env.MATA_PAY_BOOTSTRAP_CONFIRM !== BOOTSTRAP_CONFIRMATION) {
    throw new Error('Confirmation hors bande absente. Définir MATA_PAY_BOOTSTRAP_CONFIRM uniquement pour cette opération.');
  }

  console.info('Provisionnement contrôlé du premier Super Admin MATA-PAY ADMIN');
  console.info('Le compte sera actif avec le rôle SA et des droits initiaux limités au profil personnel et au tableau de bord SA en lecture seule.');
  console.info('Aucun droit de gestion globale, de modification de permissions ou d’opération financière ne sera accordé.');

  let professionalIdentifier: string;
  let password: string;

  if (process.env.GITHUB_ACTIONS === 'true') {
    // Non-interactive mode is restricted to a manually dispatched, protected GitHub Environment.
    professionalIdentifier = (process.env.MATA_PAY_SA_IDENTIFIER ?? '').trim();
    password = process.env.MATA_PAY_SA_INITIAL_PASSWORD ?? '';
    if (process.env.MATA_PAY_BOOTSTRAP_APPROVAL !== 'PREMIER-SA-CONFIRME') {
      throw new Error('Confirmation explicite absente : aucun compte créé.');
    }
    if (!professionalIdentifier || !password) {
      throw new Error('Identifiant ou mot de passe initial absent des secrets de l’environnement GitHub.');
    }
  } else {
    professionalIdentifier = await askVisible('Identifiant professionnel : ');
    password = await askHidden('Mot de passe initial (16 à 128 caractères) : ');
    const confirmation = await askHidden('Confirmer le mot de passe : ');
    if (password !== confirmation) throw new Error('Les deux saisies ne correspondent pas.');
    const approval = await askVisible('Pour créer le premier SA, saisir PREMIER-SA-CONFIRME : ');
    if (approval !== 'PREMIER-SA-CONFIRME') {
      throw new Error('Confirmation absente : aucun compte créé.');
    }
  }

  if (professionalIdentifier.length < 3 || professionalIdentifier.length > 80) {
    throw new Error('Identifiant invalide : 3 à 80 caractères requis.');
  }
  if (password.length < 16 || password.length > 128) {
    throw new Error('Le mot de passe doit contenir entre 16 et 128 caractères.');
  }

  const passwordHash = await hashPassword(password);
  const account = await prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { code: 'SA' } });
    const initialPermissions = await tx.permission.findMany({
      where: { code: { in: ['admin.profile.read', 'admin.sa.overview.read'] } },
    });
    if (!role || initialPermissions.length !== 2) {
      throw new Error('Catalogue absent : exécuter le seed approuvé avant le provisionnement.');
    }

    const existingSaAccounts = await tx.adminAccountRole.count({
      where: { roleId: role.id },
    });
    if (existingSaAccounts > 0) {
      throw new Error('Un compte portant déjà le rôle SA existe. Le bootstrap initial est verrouillé.');
    }

    const existingRoleGrants = await tx.rolePermission.count({
      where: { roleId: role.id },
    });
    if (existingRoleGrants > 0) {
      throw new Error('Le rôle SA possède déjà des permissions. Vérifier la gouvernance avant le bootstrap.');
    }

    const created = await tx.adminAccount.create({
      data: {
        professionalIdentifier,
        passwordHash,
        status: 'ACTIVE',
        roles: { create: { role: { connect: { id: role.id } } } },
      },
      select: { id: true, professionalIdentifier: true, status: true, createdAt: true },
    });

    for (const permission of initialPermissions) {
      await tx.rolePermission.create({
        data: {
          role: { connect: { id: role.id } },
          permission: { connect: { id: permission.id } },
        },
      });
    }

    const head = await tx.auditChainHead.findUnique({
      where: { id: 'global' },
      select: { eventHash: true },
    });
    const previousEventHash = head?.eventHash ?? null;
    const event = createAuditEvent({
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      actorAccountId: 'SYSTEM',
      actorType: 'SYSTEM',
      action: 'ADMIN_FIRST_SUPER_ADMIN_BOOTSTRAPPED',
      targetAccountId: created.id,
      scope: 'SYSTEM_BOOTSTRAP',
      requestId: randomUUID(),
      reason: 'Création hors bande du premier SA ; droits initiaux limités au profil personnel et au tableau de bord SA en lecture seule.',
      outcome: 'SUCCESS',
      previousEventHash,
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

    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  console.info('Premier compte SA créé et journalisé.');
  console.info(JSON.stringify(account, null, 2));
  console.info('Prochaine étape obligatoire : connexion, enrôlement TOTP et conservation des codes de récupération hors ligne.');
  console.info('Le compte reçoit uniquement admin.profile.read et admin.sa.overview.read (lecture seule). Les droits de gestion restent bloqués tant que la matrice de permissions n’est pas approuvée.');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Échec du provisionnement.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
